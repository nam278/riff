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
import type { GapMode } from '@/lib/storage';
import type { Msg, TranscriptResult } from '@/lib/messages';
import type { VideoRecord } from '@/lib/storage';
import {
  isCommandResponse,
  isRouteError,
  isTranscriptResult,
  isVideoState,
} from '../guards';
import { sendRouteMessage } from '../messaging';
import {
  loadCachedVideo,
  loadProgress,
  persistProgressNow,
  saveVideoRecord,
} from '../progress';
import {
  commandErrorMessage,
  createDefaultProgress,
  gapMsForRange,
  loopStoppedMessage,
  selectLoopRange,
  transcriptFailureCopy,
  useRiffStore,
} from '../store';

const POLL_MS = 1000;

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
  stopRiff: () => Promise<void>;
  selectRiff: (segmentId: string) => Promise<void>;
  setRate: (rate: number) => void;
  commitRate: (rate: number) => void;
  setRepeats: (repeats: number) => void;
  setGapMode: (mode: GapMode) => void;
  beginManual: () => void;
  setPointA: () => void;
  setPointB: () => void;
  nudgePoint: (which: 'a' | 'b', deltaMs: number) => void;
  playManual: () => Promise<void>;
  saveMark: () => Promise<void>;
  selectMark: (markId: string) => Promise<void>;
  deleteMark: (markId: string) => Promise<void>;
};

export function useRiffSession(): RiffSession {
  const loadSeq = useRef(0);
  const loadingFor = useRef<string | null>(null);
  const refreshRef = useRef<() => void>(() => {});

  const loadVideo = useCallback(async (videoId: string) => {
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
      if (cached) {
        useRiffStore.getState().applyCachedTranscript(cached);
        return;
      }

      const tabId = useRiffStore.getState().tabId ?? undefined;
      const response = await sendRouteMessage({
        type: 'FETCH_TRANSCRIPT',
        videoId,
        tabId,
      });
      if (!isCurrent()) {
        return;
      }

      if (response === null) {
        useRiffStore.getState().applyTranscriptFailure('fetch-failed');
        toast.warning('Không tải được phụ đề — chuyển sang A/B thủ công.');
        return;
      }
      if (isRouteError(response)) {
        if (response.error === 'no-youtube-tab') {
          useRiffStore.getState().markNoYouTubeTab();
          return;
        }
        useRiffStore.getState().applyTranscriptFailure('fetch-failed');
        toast.warning('Không tải được phụ đề — chuyển sang A/B thủ công.');
        return;
      }
      if (!isTranscriptResult(response)) {
        useRiffStore.getState().applyTranscriptFailure('fetch-failed');
        toast.error('Phản hồi phụ đề không hợp lệ.');
        return;
      }
      if (!response.ok) {
        useRiffStore.getState().applyTranscriptFailure(response.reason);
        const copy = transcriptFailureCopy(response.reason);
        if (copy.tone === 'destructive') {
          toast.error(copy.title);
        } else {
          toast.warning(copy.title);
        }
        return;
      }

      useRiffStore.getState().applyTranscript(response);
      void saveVideoRecord(toVideoRecord(response));
    } finally {
      if (seq === loadSeq.current) {
        loadingFor.current = null;
      }
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let polling = false;
    let unavailable = 0;
    let refresh: () => void = () => {};

    const tick = async () => {
      if (disposed || polling) {
        return;
      }
      if (document.visibilityState !== 'visible') {
        return;
      }

      polling = true;
      try {
        const response = await sendRouteMessage({ type: 'GET_VIDEO_STATE' });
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
          toast.info('Đang quảng cáo — loop sẽ tạm dừng.');
        }

        if (sync.reset && response.hasVideo && response.videoId && !response.isLive) {
          void loadVideo(response.videoId);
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
    }, POLL_MS);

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
  }, [loadVideo]);

  const stopRiff = useCallback(async () => {
    const state = useRiffStore.getState();
    useRiffStore.getState().setLoopPhase('idle');
    if (state.tabId === null) {
      return;
    }
    await sendRouteMessage({ type: 'STOP', tabId: state.tabId });
  }, []);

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

    const message: Msg = {
      type: 'PLAY_RIFF',
      tabId: state.tabId ?? undefined,
      startMs: range.startMs,
      endMs: range.endMs,
      rate: state.rate,
      repeats: state.repeats,
      gapMs: gapMsForRange(range.startMs, range.endMs, state.gapMode),
    };
    const response = await sendRouteMessage(message);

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
      return;
    }

    useRiffStore.getState().setLoopPhase('playing', 1, state.repeats);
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

  const setRepeats = useCallback((repeats: number) => {
    useRiffStore.getState().setRepeats(repeats);
  }, []);

  const setGapMode = useCallback((mode: GapMode) => {
    useRiffStore.getState().setGapMode(mode);
  }, []);

  const beginManual = useCallback(() => {
    void stopLoopIfNeeded();
    useRiffStore.getState().beginManual();
  }, [stopLoopIfNeeded]);

  const setPointA = useCallback(() => {
    void stopLoopIfNeeded();
    const state = useRiffStore.getState();
    state.setManualPoint('a', state.currentTimeMs);
  }, [stopLoopIfNeeded]);

  const setPointB = useCallback(() => {
    void stopLoopIfNeeded();
    const state = useRiffStore.getState();
    state.setManualPoint('b', state.currentTimeMs);
  }, [stopLoopIfNeeded]);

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
      toast.error('Đặt đủ A và B trước khi lưu mark.');
      return;
    }

    state.addLoopMark({
      id: `mark_${range.startMs}_${range.endMs}`,
      startMs: range.startMs,
      endMs: range.endMs,
    });
    await persistProgressNow();
    toast.success('Đã lưu mark A/B.');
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
    toast('Đã xoá mark.');
  }, []);

  return useMemo(
    () => ({
      refresh: () => refreshRef.current(),
      playRiff,
      stopRiff,
      selectRiff,
      setRate,
      commitRate,
      setRepeats,
      setGapMode,
      beginManual,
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
      stopRiff,
      selectRiff,
      setRate,
      commitRate,
      setRepeats,
      setGapMode,
      beginManual,
      setPointA,
      setPointB,
      nudgePoint,
      saveMark,
      selectMark,
      deleteMark,
    ],
  );
}
