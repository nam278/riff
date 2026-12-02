/**
 * `/btw` preference (v1.8): one boolean in `Index.settings`.
 *
 * Follows the lookup preference pattern so the Settings toggle and the panel
 * share one value and a click wins over the slower mount-time read.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_SETTINGS, getRiffStorage } from '@/lib/storage';

export type BtwPreference = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
};

export function useBtwPreference(): BtwPreference {
  const [enabled, setEnabledState] = useState(
    () => DEFAULT_SETTINGS.aiBtwEnabled,
  );
  const pickedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const index = await getRiffStorage().getIndex();
        if (cancelled || pickedRef.current) {
          return;
        }
        setEnabledState(index.settings.aiBtwEnabled);
      } catch {
        // Storage unavailable: keep the default (off) for this panel session.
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
        await getRiffStorage().updateSettings({ aiBtwEnabled: next });
      } catch {
        // The in-memory preference still works for this panel session.
      }
    })();
  }, []);

  return { enabled, setEnabled };
}
