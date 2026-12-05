/**
 * Translation preferences (tickets #16–#17): on/off and source persisted in
 * `Index.settings`. Mirrors `useThemePreference` so header controls behave the
 * same on mount and a click wins over the slower storage read.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_SETTINGS, getRiffStorage } from '@/lib/storage';
import type { TranslationSource } from '@/lib/translation';

export function useTranslationPreference(): {
  enabled: boolean;
  source: TranslationSource;
  preferVietnameseCaptions: boolean;
  preferAiOverOnDevice: boolean;
  setEnabled: (enabled: boolean) => void;
  setSource: (source: TranslationSource) => void;
  setPreferVietnameseCaptions: (enabled: boolean) => void;
  setPreferAiOverOnDevice: (enabled: boolean) => void;
} {
  const [enabled, setEnabledState] = useState(
    DEFAULT_SETTINGS.translationEnabled,
  );
  const [source, setSourceState] = useState<TranslationSource>(
    DEFAULT_SETTINGS.translationSource,
  );
  const [preferVietnameseCaptions, setPreferVietnameseCaptionsState] =
    useState(DEFAULT_SETTINGS.preferVietnameseCaptions);
  const [preferAiOverOnDevice, setPreferAiOverOnDeviceState] = useState(
    DEFAULT_SETTINGS.preferAiOverOnDevice,
  );
  /** A user click wins over the slower mount-time index read. */
  const enabledPickedRef = useRef(false);
  const sourcePickedRef = useRef(false);
  const preferPickedRef = useRef(false);
  const preferAiPickedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const index = await getRiffStorage().getIndex();
        if (cancelled) {
          return;
        }
        if (!enabledPickedRef.current) {
          setEnabledState(index.settings.translationEnabled);
        }
        if (!sourcePickedRef.current) {
          setSourceState(index.settings.translationSource);
        }
        if (!preferPickedRef.current) {
          setPreferVietnameseCaptionsState(
            index.settings.preferVietnameseCaptions,
          );
        }
        if (!preferAiPickedRef.current) {
          setPreferAiOverOnDeviceState(
            index.settings.preferAiOverOnDevice,
          );
        }
      } catch {
        // Storage unavailable: keep the defaults (off, auto, native VI on).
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
        await getRiffStorage().updateSettings({ translationEnabled: next });
      } catch {
        // The in-memory toggle still works for this panel session.
      }
    })();
  }, []);

  const setSource = useCallback((next: TranslationSource) => {
    sourcePickedRef.current = true;
    setSourceState(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({ translationSource: next });
      } catch {
        // The in-memory source still works for this panel session.
      }
    })();
  }, []);

  const setPreferVietnameseCaptions = useCallback((next: boolean) => {
    preferPickedRef.current = true;
    setPreferVietnameseCaptionsState(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({
          preferVietnameseCaptions: next,
        });
      } catch {
        // The in-memory toggle still works for this panel session.
      }
    })();
  }, []);

  const setPreferAiOverOnDevice = useCallback((next: boolean) => {
    preferAiPickedRef.current = true;
    setPreferAiOverOnDeviceState(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({
          preferAiOverOnDevice: next,
        });
      } catch {
        // The in-memory toggle still works for this panel session.
      }
    })();
  }, []);

  return {
    enabled,
    source,
    preferVietnameseCaptions,
    preferAiOverOnDevice,
    setEnabled,
    setSource,
    setPreferVietnameseCaptions,
    setPreferAiOverOnDevice,
  };
}
