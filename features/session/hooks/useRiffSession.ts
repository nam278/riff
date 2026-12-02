/**
 * Side-panel session orchestration (design spec §4.1, §4.3, §6, §7).
 *
 * Owns the Chrome effects around the pure store:
 *   - poll `GET_VIDEO_STATE` once per second while the panel is visible;
 *   - reset on `videoId`/`tabId` change and load progress + transcript;
 *   - listen for `LOOP_PHASE` / `LOOP_STOPPED` / `VIDEO_CHANGED`;
 *   - send `PLAY_RIFF`, `STOP`, `SET_RATE`, `FETCH_TRANSCRIPT`.
 *
 * The service worker owns no state, so every command carries the last resolved
 * `tabId`; the background re-validates it before routing.
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { toast } from 'sonner';

import { isLoopEvent } from '@/lib/background-router';
import type { Msg, TranscriptResult } from '@/lib/messages';
import type { PracticeMode } from '@/lib/modes';
import type { VideoRecord } from '@/lib/storage';
import {
  classifyTranscriptResponse,
  isCommandResponse,
  isRouteError,
  isVideoState,
  shouldRetryTranscript,
  TRANSCRIPT_RETRY_DELAY_MS,
} from '@/app/sidepanel/guards';
import { sendRouteMessage } from '@/app/sidepanel/messaging';
import {
  loadCachedVideo,
  loadProgress,
  persistProgressNow,
  saveVideoRecord,
} from '@/app/sidepanel/progress';
import {
  commandErrorMessage,
  createDefaultProgress,
  freshPointMs,
  loopStoppedMessage,
  oneShotPlayback,
  planTranscriptLoad,
  pollTabId,
  selectLoopRange,
  shouldLoadAfterAd,
  shouldLoadVideoNow,
  transcriptFailureCopy,
  useRiffStore,
  type LoopRange,
} from '@/app/sidepanel/store';

const POLL_MS = 1000;
/** Xem highlights the playing sentence, so it needs a tighter clock. */
const WATCH_POLL_MS = 500;

function toVideoRecord(result: Extract<TranscriptResult, { ok: true }>): VideoRecord {
  return {
    videoId: result.videoId,
    title: result.title,
    channel: result.channel,
    durationMs: Math.max(0, Math.round(result.durationMs)),
    thumbnailUrl: result.thumbnailUrl,
    transcript: {
      segments: result.segments,
      track: result.track,
      format: result.format,
      lang: result.lang,
      fetchedAt: Date.now(),
      parserVersion: result.parserVersion,
    },
  };
}

export type RiffSession = {
  refresh: () => void;
  playRiff: () => Promise<void>;
  playRangeOnce: (startMs: number, endMs: number) => Promise<boolean>;
  stopRiff: () => Promise<void>;
  stopLoopIfNeeded: () => Promise<void>;
  selectRiff: (segmentId: string) => Promise<void>;
  /** Xem: select a sentence, persist it, then seek + play from its start. */
  seekToSegment: (segmentId: string) => Promise<void>;
  rateRiff: (riffId: string, rating: 'good' | 'again') => void;
  setRate: (rate: number) => void;
  commitRate: (rate: number) => void;
  /** Change the video rate without changing the saved riff-speed setting. */
  setVideoRate: (rate: number) => void;
  setPointA: () => Promise<void>;
  setPointB: () => Promise<void>;
  nudgePoint: (which: 'a' | 'b', deltaMs: number) => void;
  playManual: () => Promise<void>;
  saveMark: () => Promise<void>;
  selectMark: (markId: string) => Promise<void>;
  deleteMark: (markId: string) => Promise<void>;
};

export function useRiffSession(
  practiceMode: PracticeMode = 'watch',
): RiffSession {
  const loadSeq = useRef(0);
  const loadingFor = useRef<string | null>(null);
  const refreshRef = useRef<() => void>(() => {});

  const requestTranscript = useCallback(
    async (videoId: string, seq: number, background: boolean): Promise<void> => {
      const tabId = useRiffStore.getState().tabId ?? undefined;
      const isCurrent = () =>
        seq === loadSeq.current && useRiffStore.getState().videoId === videoId;

      let retries = 0;
      for (;;) {
        const response = await sendRouteMessage({
          type: 'FETCH_TRANSCRIPT',
          videoId,
          tabId,
        });
        if (!isCurrent()) {
          return;
        }

        const outcome = classifyTranscriptResponse(response);
        if (shouldRetryTranscript(outcome, { background, retries })) {
          retries += 1;
          // The panel can open before the content script is ready, or while a
          // pre-roll ad rejects the fetch. Retry those transient cases.
          await new Promise((resolve) => {
            window.setTimeout(resolve, TRANSCRIPT_RETRY_DELAY_MS);
          });
          if (!isCurrent()) {
            return;
          }
          continue;
        }

        if (outcome.kind === 'success') {
          useRiffStore.getState().applyTranscript(outcome.result);
          void saveVideoRecord(toVideoRecord(outcome.result));
          return;
        }

        // A background refresh must never replace a cached view with a failure
        // or a toast. The cache stays until the next successful refresh.
        if (background) {
          return;
        }

        if (outcome.kind === 'route-error' && outcome.error === 'no-youtube-tab') {
          useRiffStore.getState().markNoYouTubeTab();
          return;
        }
        if (outcome.kind === 'failure') {
          useRiffStore.getState().applyTranscriptFailure(outcome.reason);
          const copy = transcriptFailureCopy(outcome.reason);
          if (copy.tone === 'destructive') {
            toast.error(copy.title);
          } else {
            toast.warning(copy.title);
          }
          return;
        }

        useRiffStore.getState().applyTranscriptFailure('fetch-failed');
        if (outcome.kind === 'invalid') {
          toast.error('Phản hồi phụ đề không hợp lệ.');
        } else {
          toast.warning('Không tải được phụ đề — chuyển sang A/B thủ công.');
        }
        return;
      }
    },
    [],
  );

  const loadVideo = useCallback(
    async (videoId: string) => {
      if (loadingFor.current === videoId) {
        return;
      }

      const seq = ++loadSeq.current;
      loadingFor.current = videoId;
      const isCurrent = () =>
        seq === loadSeq.current && useRiffStore.getState().videoId === videoId;

      try {
        useRiffStore.getState().beginTranscriptLoad(videoId);
        if (!isCurrent()) {
          return;
        }

        const progressLoad = await loadProgress(videoId);
        if (!isCurrent()) {
          return;
        }
        if (progressLoad.ok) {
          useRiffStore
            .getState()
            .setProgress(progressLoad.progress ?? createDefaultProgress());
        } else {
          // Do not initialize a blank progress over data we failed to read.
          useRiffStore.getState().progressFailed();
          toast.error('Không đọc được tiến độ đã lưu — tạm thời không ghi tiến độ.');
        }

        const cached = await loadCachedVideo(videoId);
        if (!isCurrent()) {
          return;
        }

        const plan = planTranscriptLoad(cached);
        if (plan.mode === 'cache') {
          useRiffStore.getState().applyCachedTranscript(plan.record);
          // Cache-first paints instantly; refresh it quietly so a fresh
          // record never becomes permanent stale data.
          void requestTranscript(videoId, seq, true);
          return;
        }

        await requestTranscript(videoId, seq, false);
      } finally {
        if (seq === loadSeq.current) {
          loadingFor.current = null;
        }
      }
    },
    [requestTranscript],
  );

  useEffect(() => {
    let disposed = false;
    let polling = false;
    let unavailable = 0;
    let refresh: () => void = () => {};
    const pollMs = practiceMode === 'watch' ? WATCH_POLL_MS : POLL_MS;

    const tick = async () => {
      if (disposed || polling) {
        return;
      }
      if (document.visibilityState !== 'visible') {
        return;
      }

      polling = true;
      try {
        // While the mic-permission tab is active, keep talking to the YouTube
        // tab this panel is bound to. Otherwise the active-tab fallback would
        // resolve the permission page, look like "no video", and reset the
        // drill (which also closes the permission page).
        const tabId = pollTabId(useRiffStore.getState());
        const response = await sendRouteMessage({
          type: 'GET_VIDEO_STATE',
          tabId,
        });
        if (disposed) {
          return;
        }

        if (response === null) {
          unavailable += 1;
          if (unavailable >= 2) {
            useRiffStore.getState().markContentUnavailable();
          }
          return;
        }

        if (isRouteError(response)) {
          if (response.error === 'content-unavailable') {
            unavailable += 1;
            if (unavailable >= 2) {
              useRiffStore.getState().markContentUnavailable();
            }
          } else if (response.error === 'no-youtube-tab') {
            unavailable = 0;
            useRiffStore.getState().markNoYouTubeTab();
          } else {
            unavailable = 0;
            useRiffStore.getState().markRouteError(response.error);
          }
          return;
        }

        if (!isVideoState(response)) {
          useRiffStore.getState().markRouteError('route-failed');
          return;
        }

        unavailable = 0;
        const previous = useRiffStore.getState();
        const wasAd = previous.isAd;
        const sync = previous.applyVideoState(response);

        if (response.isAd && !wasAd) {
          toast.info(
            practiceMode === 'watch'
              ? 'Đang quảng cáo — video tiếp tục sau quảng cáo.'
              : 'Đang quảng cáo — loop sẽ tạm dừng.',
          );
        }

        const after = useRiffStore.getState();
        if (
          shouldLoadVideoNow({
            reset: sync.reset,
            hasVideo: response.hasVideo,
            videoId: response.videoId,
            isLive: response.isLive,
            isAd: response.isAd,
          }) &&
          response.videoId
        ) {
          void loadVideo(response.videoId);
        } else if (
          shouldLoadAfterAd({
            wasAd,
            isAd: after.isAd,
            videoId: after.videoId,
            isLive: after.isLive,
            status: after.status,
            transcriptLoading: after.transcriptLoading,
            segments: after.segments,
          }) &&
          after.videoId
        ) {
          // The first load was deferred because the ad owned the player;
          // recover that initial load only, never a manual A/B fallback.
          void loadVideo(after.videoId);
        }
      } finally {
        polling = false;
      }
    };

    refresh = () => {
      void tick();
    };
    refreshRef.current = refresh;
    void tick();
    const interval = window.setInterval(() => {
      void tick();
    }, pollMs);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void tick();
      }
    };

    const handleMessage = (
      message: unknown,
      sender: chrome.runtime.MessageSender,
    ) => {
      if (!isLoopEvent(message)) {
        return;
      }

      const state = useRiffStore.getState();
      // The panel is global; ignore loop events from a YouTube tab that is not
      // the one the background resolved for this session.
      const senderTabId = sender?.tab?.id;
      if (
        typeof senderTabId === 'number' &&
        state.tabId !== null &&
        senderTabId !== state.tabId
      ) {
        return;
      }

      if (message.type === 'LOOP_PHASE') {
        state.applyLoopEvent(message);
        return;
      }

      if (message.type === 'LOOP_STOPPED') {
        state.applyLoopEvent(message);
        const copy = loopStoppedMessage(message.reason);
        if (copy) {
          toast.info(copy);
        }
        return;
      }

      // VIDEO_CHANGED: the content script already stopped its loop. Reset the
      // panel now and fetch the new identity instead of waiting for the poll.
      if (message.videoId === state.videoId) {
        return;
      }
      state.applyLoopEvent(message);
      state.resetForVideoChange();
      refresh();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    chrome.runtime.onMessage.addListener(handleMessage);

    return () => {
      disposed = true;
      refreshRef.current = () => {};
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      chrome.runtime.onMessage.removeListener(handleMessage);
    };
  }, [loadVideo, practiceMode]);

  const stopRiff = useCallback(async () => {
    const state = useRiffStore.getState();
    useRiffStore.getState().setLoopPhase('idle');
    if (state.tabId === null) {
      return;
    }
    await sendRouteMessage({ type: 'STOP', tabId: state.tabId });
  }, []);

  const sendPlay = useCallback(
    async (range: LoopRange): Promise<boolean> => {
      const state = useRiffStore.getState();
      const message: Msg = {
        type: 'PLAY_RIFF',
        tabId: state.tabId ?? undefined,
        ...oneShotPlayback(range, state.rate),
      };
      const response = await sendRouteMessage(message);

      if (response === null) {
        toast.error('Không kết nối được tab YouTube — tải lại tab rồi thử lại.');
        return false;
      }
      if (isRouteError(response)) {
        if (response.error === 'no-youtube-tab') {
          useRiffStore.getState().markNoYouTubeTab();
        } else {
          toast.error('Không gửi được lệnh — tải lại tab YouTube rồi thử lại.');
        }
        return false;
      }
      if (!isCommandResponse(response)) {
        toast.error('Phản hồi lạ từ content script.');
        return false;
      }
      if (!response.ok) {
        toast.error(commandErrorMessage(response.error));
        return false;
      }
      return true;
    },
    [],
  );

  const playRiff = useCallback(async () => {
    const state = useRiffStore.getState();
    if (state.isAd) {
      toast.info('Đang quảng cáo — thử lại sau vài giây.');
      return;
    }
    if (state.isLive || state.status === 'live-unsupported') {
      toast.error('Video live chưa hỗ trợ.');
      return;
    }
    if (state.videoId === null || state.status === 'loading' || state.transcriptLoading) {
      return;
    }

    const range = selectLoopRange(state);
    if (!range) {
      toast.error('Chọn một riff hoặc đặt đủ A/B trước.');
      return;
    }

    const ok = await sendPlay(range);
    if (ok) {
      useRiffStore.getState().setLoopPhase('playing');
    }
  }, [sendPlay]);

  /**
   * Play a riff exactly once without the learner gap. A/B/A uses this for the
   * two original passes; completion is still reported as `LOOP_PHASE done`.
   */
  const playRangeOnce = useCallback(
    async (startMs: number, endMs: number): Promise<boolean> => {
      const state = useRiffStore.getState();
      if (
        state.tabId === null ||
        state.isAd ||
        state.isLive ||
        state.status === 'live-unsupported' ||
        !Number.isFinite(startMs) ||
        !Number.isFinite(endMs) ||
        endMs <= startMs
      ) {
        return false;
      }

      const range: LoopRange = {
        id: `aba_${Math.round(startMs)}_${Math.round(endMs)}`,
        startMs: Math.max(0, Math.round(startMs)),
        endMs: Math.max(0, Math.round(endMs)),
        source: 'segment',
      };
      const ok = await sendPlay(range);
      if (ok) {
        useRiffStore.getState().setLoopPhase('playing');
      }
      return ok;
    },
    [sendPlay],
  );

  const rateRiff = useCallback((riffId: string, rating: 'good' | 'again') => {
    useRiffStore.getState().recordRiffStatus(riffId, rating);
    void persistProgressNow();
  }, []);

  const stopLoopIfNeeded = useCallback(async () => {
    const state = useRiffStore.getState();
    if (state.loopPhase === 'idle') {
      return;
    }
    await stopRiff();
  }, [stopRiff]);

  const selectRiff = useCallback(
    async (segmentId: string) => {
      const state = useRiffStore.getState();
      if (!state.segments?.some((segment) => segment.id === segmentId)) {
        return;
      }

      if (state.loopPhase !== 'idle') {
        await stopRiff();
      }
      useRiffStore.getState().selectRiff(segmentId);
      await persistProgressNow();
      await playRiff();
    },
    [playRiff, stopRiff],
  );

  const seekToSegment = useCallback(
    async (segmentId: string) => {
      const state = useRiffStore.getState();
      const segment = state.segments?.find((item) => item.id === segmentId);
      if (!segment) {
        return;
      }

      if (state.loopPhase !== 'idle') {
        await stopRiff();
      }
      useRiffStore.getState().selectRiff(segmentId);
      await persistProgressNow();

      const after = useRiffStore.getState();
      // The video may have changed while progress was being written; never
      // seek a stale timestamp in the new video.
      if (
        after.videoId !== state.videoId ||
        !after.segments?.some((item) => item.id === segmentId)
      ) {
        return;
      }
      const response = await sendRouteMessage({
        type: 'SEEK_TO',
        tabId: after.tabId ?? undefined,
        timeMs: segment.startMs,
        play: true,
      });
      if (response === null) {
        toast.error('Không kết nối được tab YouTube — tải lại tab rồi thử lại.');
        return;
      }
      if (isRouteError(response)) {
        if (response.error === 'no-youtube-tab') {
          useRiffStore.getState().markNoYouTubeTab();
        } else {
          toast.error('Không gửi được lệnh — tải lại tab YouTube rồi thử lại.');
        }
        return;
      }
      if (!isCommandResponse(response)) {
        toast.error('Phản hồi lạ từ content script.');
        return;
      }
      if (!response.ok) {
        toast.error(commandErrorMessage(response.error));
      }
    },
    [stopRiff],
  );

  const setRate = useCallback((rate: number) => {
    useRiffStore.getState().setRate(rate);
  }, []);

  const commitRate = useCallback((rate: number) => {
    useRiffStore.getState().setRate(rate);
    const state = useRiffStore.getState();
    if (state.videoId === null || state.tabId === null) {
      return;
    }

    void sendRouteMessage({
      type: 'SET_RATE',
      tabId: state.tabId,
      rate: state.rate,
    }).then((response) => {
      if (response === null || isRouteError(response)) {
        return;
      }
      if (isCommandResponse(response) && !response.ok) {
        toast.error(commandErrorMessage(response.error));
      }
    });
  }, []);

  const setVideoRate = useCallback((rate: number) => {
    const state = useRiffStore.getState();
    if (state.tabId === null) {
      return;
    }

    void sendRouteMessage({
      type: 'SET_RATE',
      tabId: state.tabId,
      rate,
    }).then((response) => {
      if (response === null || isRouteError(response)) {
        return;
      }
      if (isCommandResponse(response) && !response.ok) {
        toast.error(commandErrorMessage(response.error));
      }
    });
  }, []);

  /**
   * A/B must use the video clock right now, not the 1s poll snapshot. The
   * response is only trusted for the same tab and video; a late reply after a
   * video change resolves to null and the caller keeps the old snapshot.
   */
  const readFreshPoint = useCallback(async (): Promise<number | null> => {
    const before = useRiffStore.getState();
    if (before.tabId === null || before.videoId === null) {
      return null;
    }

    const response = await sendRouteMessage({
      type: 'GET_VIDEO_STATE',
      tabId: before.tabId,
    });
    if (response === null || isRouteError(response) || !isVideoState(response)) {
      return null;
    }

    const current = useRiffStore.getState();
    if (current.tabId !== before.tabId || current.videoId !== before.videoId) {
      return null;
    }

    const point = freshPointMs(response, {
      tabId: before.tabId,
      videoId: before.videoId,
    });
    if (point === null) {
      return null;
    }

    current.applyVideoState(response);
    return point;
  }, []);

  const setPoint = useCallback(
    async (which: 'a' | 'b') => {
      await stopLoopIfNeeded();

      const before = useRiffStore.getState();
      const fresh = await readFreshPoint();
      const after = useRiffStore.getState();
      // Drop the write entirely when the identity changed while reading.
      if (after.tabId !== before.tabId || after.videoId !== before.videoId) {
        return;
      }

      if (fresh === null) {
        toast.warning(
          'Không lấy được thời điểm mới — dùng mốc cũ, có thể lệch vài giây.',
        );
      }
      useRiffStore.getState().setManualPoint(which, fresh ?? after.currentTimeMs);
    },
    [readFreshPoint, stopLoopIfNeeded],
  );

  const setPointA = useCallback(() => setPoint('a'), [setPoint]);
  const setPointB = useCallback(() => setPoint('b'), [setPoint]);

  const nudgePoint = useCallback(
    (which: 'a' | 'b', deltaMs: number) => {
      void stopLoopIfNeeded();
      useRiffStore.getState().nudgeManualPoint(which, deltaMs);
    },
    [stopLoopIfNeeded],
  );

  const saveMark = useCallback(async () => {
    await stopLoopIfNeeded();
    const state = useRiffStore.getState();
    const range = selectLoopRange(state);
    if (!range) {
      toast.error('Đặt đủ A và B trước khi lưu mốc.');
      return;
    }

    state.addLoopMark({
      id: `mark_${range.startMs}_${range.endMs}`,
      startMs: range.startMs,
      endMs: range.endMs,
    });
    await persistProgressNow();
    toast.success('Đã lưu mốc A/B.');
  }, [stopLoopIfNeeded]);

  const selectMark = useCallback(
    async (markId: string) => {
      await stopLoopIfNeeded();
      useRiffStore.getState().selectLoopMark(markId);
      await playRiff();
    },
    [playRiff, stopLoopIfNeeded],
  );

  const deleteMark = useCallback(async (markId: string) => {
    useRiffStore.getState().removeLoopMark(markId);
    await persistProgressNow();
    toast('Đã xoá mốc.');
  }, []);

  return useMemo(
    () => ({
      refresh: () => refreshRef.current(),
      playRiff,
      playRangeOnce,
      stopRiff,
      stopLoopIfNeeded,
      selectRiff,
      seekToSegment,
      rateRiff,
      setRate,
      commitRate,
      setVideoRate,
      setPointA,
      setPointB,
      nudgePoint,
      playManual: playRiff,
      saveMark,
      selectMark,
      deleteMark,
    }),
    [
      playRiff,
      playRangeOnce,
      stopRiff,
      stopLoopIfNeeded,
      selectRiff,
      seekToSegment,
      rateRiff,
      setRate,
      commitRate,
      setVideoRate,
      setPointA,
      setPointB,
      nudgePoint,
      saveMark,
      selectMark,
      deleteMark,
    ],
  );
}
