/**
 * Side-panel → page subtitle bridge (v1.11).
 *
 * One long-lived port per YouTube tab carries the current sentence and its
 * translation. Closing the panel disconnects the port, which removes the bar;
 * the side panel stays the only writer, so the page never fetches captions on
 * its own.
 */

import { useEffect, useMemo, useRef } from 'react';

import type { Segment } from '@/lib/messages';
import {
  PAGE_SUBTITLE_PORT,
  makePageSubtitleState,
  type PageSubtitleState,
} from '@/lib/page-subtitle';

type UsePageSubtitleInput = {
  enabled: boolean;
  tabId: number | null;
  videoId: string | null;
  segment: Pick<Segment, 'id' | 'text'> | null;
  translation: string | null;
  isAd: boolean;
};

export function usePageSubtitle({
  enabled,
  tabId,
  videoId,
  segment,
  translation,
  isAd,
}: UsePageSubtitleInput): void {
  const state = useMemo(
    () =>
      makePageSubtitleState({
        enabled,
        isAd,
        videoId,
        segment,
        translation,
      }),
    [enabled, isAd, videoId, segment?.id, segment?.text, translation],
  );
  const stateRef = useRef<PageSubtitleState | null>(state);
  stateRef.current = state;
  const portRef = useRef<chrome.runtime.Port | null>(null);
  const hasVideo = videoId !== null;

  useEffect(() => {
    if (!enabled || tabId === null || !hasVideo) {
      return;
    }

    let cancelled = false;
    let retryId: number | null = null;
    let currentPort: chrome.runtime.Port | null = null;

    const post = (port: chrome.runtime.Port | null) => {
      if (!port) {
        return;
      }
      try {
        port.postMessage(stateRef.current);
      } catch {
        // The next connect resends the current payload.
      }
    };

    const scheduleRetry = () => {
      if (cancelled || retryId !== null) {
        return;
      }
      retryId = window.setTimeout(() => {
        retryId = null;
        connect();
      }, 1000);
    };

    const connect = () => {
      if (cancelled) {
        return;
      }
      try {
        currentPort = chrome.tabs.connect(tabId, {
          name: PAGE_SUBTITLE_PORT,
        });
      } catch {
        // The content script has not loaded yet (fresh tab, extension reload).
        // Retry until the panel state or tab changes.
        scheduleRetry();
        return;
      }

      const port = currentPort;
      portRef.current = port;
      const handleDisconnect = () => {
        if (portRef.current === port) {
          portRef.current = null;
        }
        scheduleRetry();
      };
      port.onDisconnect.addListener(handleDisconnect);
      post(port);
    };

    connect();

    return () => {
      cancelled = true;
      if (retryId !== null) {
        window.clearTimeout(retryId);
      }
      const port = currentPort;
      if (port) {
        if (portRef.current === port) {
          portRef.current = null;
        }
        try {
          port.disconnect();
        } catch {
          // Already closed by the tab.
        }
      }
    };
  }, [enabled, tabId, hasVideo]);

  // A fresh port needs the current payload even when the sentence did not
  // change (tab switch, settings toggled back on).
  useEffect(() => {
    const port = portRef.current;
    if (!port) {
      return;
    }
    try {
      port.postMessage(state);
    } catch {
      // The port died between the state change and this write; hiding is
      // handled by `onDisconnect`.
    }
  }, [state, enabled, tabId, hasVideo]);
}
