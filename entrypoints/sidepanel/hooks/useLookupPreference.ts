/**
 * Lookup preferences (issue #28): persisted globally in `Index.settings`.
 * The whole bundle shares one storage read and one "click wins over read"
 * guard so the settings dialog does not flash defaults over stored values.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_SETTINGS, getRiffStorage } from '@/lib/storage';

type LookupSettings = {
  lookupEnabled: boolean;
  lookupSelection: boolean;
  lookupDoubleClick: boolean;
  lookupAutoOpen: boolean;
};

export type LookupPreference = {
  enabled: boolean;
  selection: boolean;
  doubleClick: boolean;
  autoOpen: boolean;
  setEnabled: (enabled: boolean) => void;
  setSelection: (enabled: boolean) => void;
  setDoubleClick: (enabled: boolean) => void;
  setAutoOpen: (enabled: boolean) => void;
};

function fromSettings(settings: LookupSettings): Omit<LookupPreference, 'setEnabled' | 'setSelection' | 'setDoubleClick' | 'setAutoOpen'> {
  return {
    enabled: settings.lookupEnabled,
    selection: settings.lookupSelection,
    doubleClick: settings.lookupDoubleClick,
    autoOpen: settings.lookupAutoOpen,
  };
}

export function useLookupPreference(): LookupPreference {
  const [preference, setPreference] = useState(() =>
    fromSettings({
      lookupEnabled: DEFAULT_SETTINGS.lookupEnabled,
      lookupSelection: DEFAULT_SETTINGS.lookupSelection,
      lookupDoubleClick: DEFAULT_SETTINGS.lookupDoubleClick,
      lookupAutoOpen: DEFAULT_SETTINGS.lookupAutoOpen,
    }),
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
        setPreference(fromSettings(index.settings));
      } catch {
        // Storage unavailable: keep the defaults for this panel session.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback((partial: Partial<LookupSettings>) => {
    pickedRef.current = true;
    setPreference((previous) => ({
      enabled: partial.lookupEnabled ?? previous.enabled,
      selection: partial.lookupSelection ?? previous.selection,
      doubleClick: partial.lookupDoubleClick ?? previous.doubleClick,
      autoOpen: partial.lookupAutoOpen ?? previous.autoOpen,
    }));

    void (async () => {
      try {
        await getRiffStorage().updateSettings(partial);
      } catch {
        // The in-memory preference still works for this panel session.
      }
    })();
  }, []);

  const setEnabled = useCallback(
    (enabled: boolean) => persist({ lookupEnabled: enabled }),
    [persist],
  );
  const setSelection = useCallback(
    (enabled: boolean) => persist({ lookupSelection: enabled }),
    [persist],
  );
  const setDoubleClick = useCallback(
    (enabled: boolean) => persist({ lookupDoubleClick: enabled }),
    [persist],
  );
  const setAutoOpen = useCallback(
    (enabled: boolean) => persist({ lookupAutoOpen: enabled }),
    [persist],
  );

  return {
    ...preference,
    setEnabled,
    setSelection,
    setDoubleClick,
    setAutoOpen,
  };
}
