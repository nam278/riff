/**
 * Lookup preferences (issue #28): persisted globally in `Index.settings`.
 * The whole bundle shares one storage read and one "click wins over read"
 * guard so the settings dialog does not flash defaults over stored values.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import type { LookupPreference } from '@/lib/lookup';
import type { PageLookupSettings } from '@/lib/lookup-settings';
import { DEFAULT_SETTINGS, getRiffStorage } from '@/lib/storage';

type LookupValues = Omit<
  LookupPreference,
  'setEnabled' | 'setSelection' | 'setDoubleClick' | 'setAutoOpen' | 'setPage'
>;

function fromSettings(
  settings: Pick<
    PageLookupSettings,
    | 'lookupEnabled'
    | 'lookupSelection'
    | 'lookupDoubleClick'
    | 'lookupAutoOpen'
    | 'lookupPage'
  >,
): LookupValues {
  return {
    enabled: settings.lookupEnabled,
    selection: settings.lookupSelection,
    doubleClick: settings.lookupDoubleClick,
    autoOpen: settings.lookupAutoOpen,
    page: settings.lookupPage,
  };
}

export function useLookupPreference(): LookupPreference {
  const [preference, setPreference] = useState(() =>
    fromSettings(DEFAULT_SETTINGS),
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

  const persist = useCallback((partial: Partial<PageLookupSettings>) => {
    pickedRef.current = true;
    setPreference((previous) => ({
      enabled: partial.lookupEnabled ?? previous.enabled,
      selection: partial.lookupSelection ?? previous.selection,
      doubleClick: partial.lookupDoubleClick ?? previous.doubleClick,
      autoOpen: partial.lookupAutoOpen ?? previous.autoOpen,
      page: partial.lookupPage ?? previous.page,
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
  const setPage = useCallback(
    (enabled: boolean) => persist({ lookupPage: enabled }),
    [persist],
  );

  return {
    ...preference,
    setEnabled,
    setSelection,
    setDoubleClick,
    setAutoOpen,
    setPage,
  };
}
