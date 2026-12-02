/**
 * Video-state polling and loop-event messages. Keeps the store in sync with
 * the YouTube tab and triggers the transcript loader on identity/ad changes.
 */

import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';

import {
  isRouteError,
  isVideoState,
} from '@/app/sidepanel/guards';
import { sendRouteMessage } from '@/app/sidepanel/messaging';
import {
  loopStoppedMessage,
  pollTabId,
  shouldLoadAfterAd,
  shouldLoadVideoNow,
  useRiffStore,
} from '@/app/sidepanel/store';
import { isLoopEvent } from '@/lib/background-router';
import type { PracticeMode } from '@/lib/modes';

const POLL_MS = 1000;
/** Xem highlights the playing sentence, so it needs a tighter clock. */
const WATCH_POLL_MS = 500;

export function useVideoPolling(
  loadVideo: (videoId: string) => Promise<void>,
  practiceMode: PracticeMode,
) {
  const refreshRef = useRef<() => void>(() => {});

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

  const refresh = useCallback(() => refreshRef.current(), []);
  return { refresh };
}
