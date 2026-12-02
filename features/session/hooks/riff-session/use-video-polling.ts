/**
 * Video-state polling and loop-event messages. Keeps the store in sync with
 * the YouTube tab and triggers the transcript loader on identity/ad changes.
 *
 * The cadence is adaptive: the panel needs a fresh clock while the video plays
 * in view, but a paused video or a hidden YouTube tab changes almost nothing.
 * Backing off there keeps a long transcript from re-rendering twice a second
 * for no visible benefit.
 */

import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';

import {
  isRouteError,
  isVideoState,
} from '@/app/sidepanel/guards';
import { sendRouteMessage } from '@/app/sidepanel/messaging';
import {
  ACTIVE_POLL_MS,
  PANEL_HIDDEN_POLL_MS,
  RETRY_POLL_MS,
  loopStoppedMessage,
  pollTabId,
  shouldLoadAfterAd,
  shouldLoadVideoNow,
  useRiffStore,
  videoPollDelayMs,
} from '@/app/sidepanel/store';
import { isLoopEvent } from '@/lib/background-router';
import {
  PRACTICE_MODE_CAPABILITIES,
  type PracticeMode,
} from '@/lib/modes';

export function useVideoPolling(
  loadVideo: (videoId: string) => Promise<void>,
  practiceMode: PracticeMode,
) {
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    let disposed = false;
    let polling = false;
    let unavailable = 0;
    let timer: number | null = null;
    let nextDelay = ACTIVE_POLL_MS;

    const clearTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const schedule = (delayMs: number) => {
      clearTimer();
      nextDelay = delayMs;
      if (disposed) {
        return;
      }
      timer = window.setTimeout(() => {
        void tick();
      }, delayMs);
    };

    const tick = async () => {
      if (disposed) {
        return;
      }
      // `refresh()` can fire while a slow reply is still in flight; keep the
      // timer chain alive instead of dropping the next poll.
      if (polling) {
        schedule(nextDelay);
        return;
      }
      if (document.visibilityState !== 'visible') {
        schedule(PANEL_HIDDEN_POLL_MS);
        return;
      }

      polling = true;
      let delay = RETRY_POLL_MS;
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
        delay = videoPollDelayMs(response);

        if (response.isAd && !wasAd) {
          toast.info(
            PRACTICE_MODE_CAPABILITIES[practiceMode].drill
              ? 'Đang quảng cáo — loop sẽ tạm dừng.'
              : 'Đang quảng cáo — video tiếp tục sau quảng cáo.',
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
        schedule(delay);
      }
    };

    const refresh = () => {
      clearTimer();
      void tick();
    };
    refreshRef.current = refresh;
    void tick();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        clearTimer();
        void tick();
      }
    };

    const tabs = typeof chrome === 'undefined' ? null : chrome.tabs;
    const handleActivated = () => {
      // Switching back to the YouTube tab should catch up immediately; an
      // activation elsewhere is also a cheap hint that the tab is now hidden.
      clearTimer();
      void tick();
    };
    tabs?.onActivated?.addListener(handleActivated);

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
      refreshRef.current();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    chrome.runtime.onMessage.addListener(handleMessage);

    return () => {
      disposed = true;
      refreshRef.current = () => {};
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibility);
      tabs?.onActivated?.removeListener(handleActivated);
      chrome.runtime.onMessage.removeListener(handleMessage);
    };
  }, [loadVideo, practiceMode]);

  const refresh = useCallback(() => refreshRef.current(), []);
  return { refresh };
}
