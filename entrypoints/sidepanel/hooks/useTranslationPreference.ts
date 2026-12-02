/**
 * Translation on/off preference (ticket #16): persisted in `Index.settings`
 * and defaulted off. Mirrors `useThemePreference` so the two header toggles
 * behave the same on mount.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_SETTINGS, getRiffStorage } from '@/lib/storage';

export function useTranslationPreference(): {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
} {
  const [enabled, setEnabledState] = useState(
    DEFAULT_SETTINGS.translationEnabled,
  );
  /** A user click wins over the slower mount-time index read. */
  const userPickedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const index = await getRiffStorage().getIndex();
        if (cancelled || userPickedRef.current) {
          return;
        }
        setEnabledState(index.settings.translationEnabled);
      } catch {
        // Storage unavailable: keep the default (off).
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    userPickedRef.current = true;
    setEnabledState(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({ translationEnabled: next });
      } catch {
        // The in-memory toggle still works for this panel session.
      }
    })();
  }, []);

  return { enabled, setEnabled };
}
