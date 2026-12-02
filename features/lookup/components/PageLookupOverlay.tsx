/**
 * Lookup overlay for any web page (v1.5). It shares the card and selection
 * hook with the side panel, but reads the outer page's selection instead of
 * transcript text. Settings arrive as props because content scripts cannot
 * read the access-restricted `chrome.storage.local`.
 */

import { useCallback, useEffect, useState } from 'react';

import { LookupCard } from '@/features/lookup/components/LookupCard';
import { useTextLookup } from '@/features/lookup/hooks/useTextLookup';
import {
  LookupError,
  isLookupResponse,
  type LookupRequest,
  type LookupResult,
} from '@/lib/lookup';
import {
  isPageLookupEnabled,
  type PageLookupSettings,
} from '@/lib/lookup-settings';
import { resolveTheme, type ResolvedTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

const DARK_QUERY = '(prefers-color-scheme: dark)';

export function PageLookupOverlay({
  settings,
}: {
  settings: PageLookupSettings;
}) {
  const [prefersDark, setPrefersDark] = useState(
    () => window.matchMedia(DARK_QUERY).matches,
  );

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    const sync = () => setPrefersDark(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const resolved: ResolvedTheme = resolveTheme(settings.theme, prefersDark);

  const lookupViaBackground = useCallback(
    async (text: string): Promise<LookupResult> => {
      const request: LookupRequest = { type: 'LOOKUP_TEXT', text };
      let response: unknown;
      try {
        response = await chrome.runtime.sendMessage(request);
      } catch {
        throw new LookupError('network');
      }
      if (!isLookupResponse(response)) {
        throw new LookupError('failed');
      }
      if (!response.ok) {
        throw new LookupError(response.error);
      }
      return response.result;
    },
    [],
  );

  const lookup = useTextLookup({
    enabled: isPageLookupEnabled(settings),
    selection: settings.lookupSelection,
    doubleClick: settings.lookupDoubleClick,
    autoOpen: settings.lookupAutoOpen,
    videoId: null,
    scope: 'page',
    lookup: lookupViaBackground,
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
    <div
      className={cn('riff-page-lookup font-sans', resolved === 'dark' && 'dark')}
      data-theme-style={settings.themeStyle}
      style={{ colorScheme: resolved }}
    >
      <LookupCard
        onClose={lookup.close}
        onOpen={lookup.open}
        onRetry={lookup.retry}
        state={lookup.state}
      />
    </div>
  );
}
