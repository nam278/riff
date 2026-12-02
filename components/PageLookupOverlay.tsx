/**
 * Lookup overlay for any web page (v1.5). It shares the card and selection
 * hook with the side panel, but reads the outer page's selection instead of
 * transcript text. Mounted inside a Shadow DOM by `lookup.content.ts`.
 */

import { useEffect, useState } from 'react';

import { LookupCard } from '@/components/LookupCard';
import { useTextLookup } from '@/components/useTextLookup';
import { getRiffStorage, DEFAULT_SETTINGS, type Settings } from '@/lib/storage';
import { resolveTheme, type ResolvedTheme } from '@/lib/theme';

type LookupSettings = Pick<
  Settings,
  | 'lookupEnabled'
  | 'lookupSelection'
  | 'lookupDoubleClick'
  | 'lookupAutoOpen'
  | 'lookupPage'
  | 'theme'
  | 'themeStyle'
>;

const DARK_QUERY = '(prefers-color-scheme: dark)';

function pickSettings(settings: Settings): LookupSettings {
  return {
    lookupEnabled: settings.lookupEnabled,
    lookupSelection: settings.lookupSelection,
    lookupDoubleClick: settings.lookupDoubleClick,
    lookupAutoOpen: settings.lookupAutoOpen,
    lookupPage: settings.lookupPage,
    theme: settings.theme,
    themeStyle: settings.themeStyle,
  };
}

const INITIAL_SETTINGS = pickSettings(DEFAULT_SETTINGS);

export function PageLookupOverlay({ host }: { host: HTMLElement }) {
  const [settings, setSettings] = useState<LookupSettings>(INITIAL_SETTINGS);
  const [prefersDark, setPrefersDark] = useState(
    () => window.matchMedia(DARK_QUERY).matches,
  );

  useEffect(() => {
    let alive = true;

    const load = () => {
      void getRiffStorage()
        .getIndex()
        .then((index) => {
          if (alive) {
            setSettings(pickSettings(index.settings));
          }
        })
        .catch(() => {
          // Keep the defaults; the card simply stays off if storage fails.
        });
    };

    const handleChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName === 'local' && changes.index) {
        load();
      }
    };

    load();
    chrome.storage.onChanged.addListener(handleChange);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(handleChange);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    const sync = () => setPrefersDark(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const resolved: ResolvedTheme = resolveTheme(settings.theme, prefersDark);
  useEffect(() => {
    host.dataset.themeStyle = settings.themeStyle;
    host.classList.toggle('dark', resolved === 'dark');
    host.style.colorScheme = resolved;
  }, [host, resolved, settings.themeStyle]);

  const lookup = useTextLookup({
    enabled: settings.lookupEnabled && settings.lookupPage,
    selection: settings.lookupSelection,
    doubleClick: settings.lookupDoubleClick,
    autoOpen: settings.lookupAutoOpen,
    videoId: null,
    scope: 'page',
  });

  const { close } = lookup;
  useEffect(() => {
    window.addEventListener('popstate', close);
    // YouTube SPA navigation keeps the document alive.
    document.addEventListener('yt-navigate-finish', close);
    return () => {
      window.removeEventListener('popstate', close);
      document.removeEventListener('yt-navigate-finish', close);
    };
  }, [close]);

  return (
    <LookupCard
      onClose={lookup.close}
      onOpen={lookup.open}
      onRetry={lookup.retry}
      state={lookup.state}
    />
  );
}
