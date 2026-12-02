import { useEffect, useState } from 'react';

import { PageLookupOverlay } from '@/features/lookup/components/PageLookupOverlay';
import type { PageSubtitleSettings } from '@/lib/page-subtitle';
import { cn } from '@/lib/utils';

/**
 * YouTube keeps its light/dark switch as the `dark` attribute on <html>.
 * Watching it lets the strip follow the page theme rather than the extension
 * theme, so it blends with the player.
 */
function readYouTubeDark(): boolean {
  const root = document.documentElement;
  return root.hasAttribute('dark') || root.getAttribute('dark') === 'true';
}

/**
 * Read-only caption strip under the player. It follows YouTube's light/dark
 * theme (not the extension theme) and reuses the same lookup card/stack as the
 * page-wide overlay for selections inside the strip.
 */
export function PageSubtitleBar({
  settings,
  shadowRoot,
  text,
  translation,
}: {
  settings: PageSubtitleSettings;
  shadowRoot: ShadowRoot | null;
  text: string;
  translation: string | null;
}) {
  const [youtubeDark, setYoutubeDark] = useState(readYouTubeDark);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setYoutubeDark(readYouTubeDark());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributeFilter: ['dark'], attributes: true });
    return () => observer.disconnect();
  }, []);

  if (text.trim().length === 0) {
    return null;
  }

  return (
    <div
      className={cn('riff-page-subtitle', youtubeDark && 'dark')}
      data-theme={youtubeDark ? 'dark' : 'light'}
      data-theme-style={settings.themeStyle}
    >
      <section aria-label="Phụ đề Riff" className="riff-page-subtitle__bar">
        <p
          className="riff-page-subtitle__en"
          data-lookup-scope=""
          data-lookup-text=""
          lang="en"
        >
          {text}
        </p>
        {translation === null ? (
          settings.translationEnabled ? (
            <p
              aria-hidden="true"
              className="riff-page-subtitle__vi"
              lang="vi"
            >
              &#160;
            </p>
          ) : null
        ) : (
          <p className="riff-page-subtitle__vi" lang="vi">
            {translation}
          </p>
        )}
      </section>
      <PageLookupOverlay
        enabled={
          settings.lookup.lookupEnabled &&
          (settings.lookup.lookupSelection ||
            settings.lookup.lookupDoubleClick)
        }
        selectionRoot={shadowRoot}
        settings={settings.lookup}
        shadowRoot={shadowRoot}
      />
    </div>
  );
}
