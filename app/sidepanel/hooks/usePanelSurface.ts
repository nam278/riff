/**
 * The stored panel surface, shared by the Chrome side panel and the in-page
 * iframe (v1.24, issue #89).
 *
 * The Chrome side panel must not mount the drill controller while the in-page
 * host owns the video surface, so `App` waits for this read before choosing
 * the dormant or active view. A settings change from the popup (or the other
 * surface) updates an already-open panel without a reload.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  DEFAULT_PANEL_SURFACE,
  panelSurfaceTransition,
  type PanelSurface,
} from '@/lib/in-page-panel';
import { INDEX_KEY, getRiffStorage } from '@/lib/storage';

import { sendRouteMessage } from '../messaging';
import {
  isInPagePanelFrame,
  panelSurfaceFromIndex,
} from '../rules';

const SWITCH_FAILED = 'Không chuyển được về side panel. Thử lại.';

export type PanelSurfaceState = {
  /** `null` until the stored index has been read. */
  surface: PanelSurface | null;
  /** True for `sidepanel.html?surface=in-page`, the host's active iframe. */
  inPageFrame: boolean;
  switching: boolean;
  error: string | null;
  switchToSidePanel: () => void;
};

export function usePanelSurface(): PanelSurfaceState {
  const [inPageFrame] = useState(() =>
    isInPagePanelFrame(window.location.search),
  );
  const [surface, setSurface] = useState<PanelSurface | null>(null);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Ignore the index echo of our own switch until the host has closed. */
  const switchingRef = useRef(false);
  /** A broadcast that arrives before the first read must win over it. */
  const changedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    void getRiffStorage()
      .getIndex()
      .then((index) => {
        if (!cancelled && !changedRef.current) {
          setSurface(index.settings.panelSurface);
        }
      })
      .catch(() => {
        if (!cancelled && !changedRef.current) {
          // The host only creates the in-page iframe for an in-page open, so
          // keep it running if this one read failed.
          setSurface(inPageFrame ? 'in-page' : DEFAULT_PANEL_SURFACE);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [inPageFrame]);

  useEffect(() => {
    if (
      typeof chrome === 'undefined' ||
      chrome.storage?.onChanged === undefined
    ) {
      return;
    }

    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local' || switchingRef.current) {
        return;
      }
      const change = changes[INDEX_KEY];
      if (change === undefined) {
        return;
      }
      const next = panelSurfaceFromIndex(change.newValue);
      if (next !== null) {
        changedRef.current = true;
        setSurface(next);
      }
    };

    chrome.storage.onChanged.addListener(listener);
    return () => {
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);

  const switchToSidePanel = useCallback(() => {
    if (switchingRef.current) {
      return;
    }

    switchingRef.current = true;
    setSwitching(true);
    setError(null);

    void (async () => {
      try {
        // `side` first: the host follows the settings broadcast and tears the
        // iframe down even if the explicit close below never arrives.
        await getRiffStorage().updateSettings(
          panelSurfaceTransition('open-side-panel'),
        );
      } catch {
        switchingRef.current = false;
        setSwitching(false);
        setError(SWITCH_FAILED);
        return;
      }

      // Best effort: the broadcast above already closes the host. Waiting for
      // the command keeps the controller dormant until the handoff is asked.
      await sendRouteMessage({ type: 'CLOSE_IN_PAGE_PANEL' });

      switchingRef.current = false;
      setSwitching(false);
      setSurface('side');
    })();
  }, []);

  return {
    surface,
    inPageFrame,
    switching,
    error,
    switchToSidePanel,
  };
}
