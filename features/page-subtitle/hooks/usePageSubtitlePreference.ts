/**
 * Page subtitle preferences (v1.11): persisted globally in `Index.settings`,
 * with the same click-wins-over-slow-read rule as the other preferences.
 * v1.16 adds the in-player overlay placement without changing the master
 * on/off switch.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_SETTINGS, getRiffStorage } from '@/lib/storage';

export function usePageSubtitlePreference(): {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  inVideo: boolean;
  setInVideo: (inVideo: boolean) => void;
} {
  const [enabled, setEnabledState] = useState(DEFAULT_SETTINGS.pageSubtitle);
  const [inVideo, setInVideoState] = useState(
    DEFAULT_SETTINGS.pageSubtitleInVideo,
  );
  /** A user click wins over the slower mount-time index read, per field. */
  const enabledPickedRef = useRef(false);
  const inVideoPickedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const index = await getRiffStorage().getIndex();
        if (cancelled) {
          return;
        }
        if (!enabledPickedRef.current) {
          setEnabledState(index.settings.pageSubtitle);
        }
        if (!inVideoPickedRef.current) {
          setInVideoState(index.settings.pageSubtitleInVideo);
        }
      } catch {
        // Storage unavailable: keep the defaults for this panel session.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    enabledPickedRef.current = true;
    setEnabledState(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({ pageSubtitle: next });
      } catch {
        // The in-memory toggle still works for this panel session.
      }
    })();
  }, []);

  const setInVideo = useCallback((next: boolean) => {
    inVideoPickedRef.current = true;
    setInVideoState(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({
          pageSubtitleInVideo: next,
        });
      } catch {
        // The in-memory toggle still works for this panel session.
      }
    })();
  }, []);

  return { enabled, setEnabled, inVideo, setInVideo };
}
