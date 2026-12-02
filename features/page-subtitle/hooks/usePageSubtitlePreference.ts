/**
 * Page subtitle preference (v1.11): persisted globally in `Index.settings`,
 * with the same click-wins-over-slow-read rule as the other preferences.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_SETTINGS, getRiffStorage } from '@/lib/storage';

export function usePageSubtitlePreference(): {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
} {
  const [enabled, setEnabledState] = useState(DEFAULT_SETTINGS.pageSubtitle);
  /** A user click wins over the slower mount-time index read. */
  const pickedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const index = await getRiffStorage().getIndex();
        if (cancelled || pickedRef.current) {
          return;
        }
        setEnabledState(index.settings.pageSubtitle);
      } catch {
        // Storage unavailable: keep the bar on for this panel session.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    pickedRef.current = true;
    setEnabledState(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({ pageSubtitle: next });
      } catch {
        // The in-memory toggle still works for this panel session.
      }
    })();
  }, []);

  return { enabled, setEnabled };
}
