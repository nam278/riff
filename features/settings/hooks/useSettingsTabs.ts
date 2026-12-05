import { useCallback, useEffect, useState } from 'react';

export type SettingsTabsController = {
  tab: string;
  visitedTabs: ReadonlySet<string>;
  selectTab: (value: string) => void;
};

/**
 * Tab state shared by the sidebar dialog and the toolbar popup. The AI tab
 * stays mounted after its first visit so an unsaved key or manually typed
 * model ID survives switching tabs while the surface is open.
 */
export function useSettingsTabs(active: boolean): SettingsTabsController {
  const [tab, setTab] = useState('appearance');
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<string>>(
    () => new Set(['appearance']),
  );

  const selectTab = useCallback((value: string) => {
    setTab(value);
    setVisitedTabs((previous) =>
      previous.has(value) ? previous : new Set(previous).add(value),
    );
  }, []);

  // At the narrowest width the six-tab strip scrolls sideways. Keep the
  // active tab in view even when the surface is resized while open.
  useEffect(() => {
    if (!active) {
      return;
    }
    document
      .getElementById('settings-tabs')
      ?.querySelector<HTMLElement>('[data-active]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, tab]);

  return { tab, visitedTabs, selectTab };
}
