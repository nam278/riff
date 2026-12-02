/**
 * Practice mode preference (issue #25): persisted globally in
 * `Index.settings`, with the same click-wins-over-slow-read rule as the theme
 * and translation preferences.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import type { PracticeMode } from '@/lib/modes';
import { DEFAULT_SETTINGS, getRiffStorage } from '@/lib/storage';

export function usePracticeModePreference(): {
  mode: PracticeMode;
  setMode: (mode: PracticeMode) => void;
} {
  const [mode, setModeState] = useState<PracticeMode>(
    DEFAULT_SETTINGS.practiceMode,
  );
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
        setModeState(index.settings.practiceMode);
      } catch {
        // Storage unavailable: keep the default practice mode.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setMode = useCallback((next: PracticeMode) => {
    pickedRef.current = true;
    setModeState(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({ practiceMode: next });
      } catch {
        // The in-memory mode still works for this panel session.
      }
    })();
  }, []);

  return { mode, setMode };
}
