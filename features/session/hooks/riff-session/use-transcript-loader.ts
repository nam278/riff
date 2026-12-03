/**
 * Transcript + progress loading for the side-panel session. Cache-first paint
 * with a quiet background refresh; every async reply is checked against the
 * current video/load sequence.
 */

import { useCallback, useRef } from 'react';
import { toast } from 'sonner';

import {
  classifyTranscriptResponse,
  shouldRetryTranscript,
  TRANSCRIPT_RETRY_DELAY_MS,
} from '@/app/sidepanel/guards';
import { sendRouteMessage } from '@/app/sidepanel/messaging';
import {
  loadCachedVideo,
  loadProgress,
  saveVideoRecord,
} from '@/app/sidepanel/progress';
import {
  createDefaultProgress,
  planTranscriptLoad,
  transcriptFailureCopy,
  useRiffStore,
} from '@/app/sidepanel/store';
import type { TranscriptResult } from '@/lib/messages';
import type { VideoRecord } from '@/lib/storage';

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

export function useTranscriptLoader() {
  const loadSeq = useRef(0);
  const loadingFor = useRef<string | null>(null);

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
        const adShowing = useRiffStore.getState().isAd;
        if (shouldRetryTranscript(outcome, { background, retries, adShowing })) {
          retries += 1;
          // The panel can open before the content script is ready. Retry only
          // the transient cases; a failure while an ad owns the player is
          // deferred to the ad-end reload instead.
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

        // Leave `transcriptLoading` set; the poll's `shouldLoadAfterAd`
        // path starts a fresh load when the ad clears.
        if (adShowing) {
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

  return { loadVideo };
}
