import { useEffect, useState, type CSSProperties } from 'react';

import { PageLookupOverlay } from '@/features/lookup/components/PageLookupOverlay';
import type { PageSubtitleSettings } from '@/lib/page-subtitle';
import {
  PAGE_SUBTITLE_OVERLAY_VI_OPACITY,
  resolvePageSubtitleStyle,
  type ResolvedPageSubtitleLine,
} from '@/lib/page-subtitle-style';
import { resolveTheme, type ResolvedTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * YouTube keeps its light/dark switch as the `dark` attribute on <html>.
 * Watching it lets the strip follow the page theme rather than the extension
 * theme, so it blends with the player.
 */
function readYouTubeDark(): boolean {
  const root = document.documentElement;
  return root.hasAttribute('dark') || root.getAttribute('dark') === 'true';
}

function lineVariables(
  line: 'en' | 'vi',
  resolved: ResolvedPageSubtitleLine,
): Record<string, string> {
  return {
    [`--riff-ps-${line}-color`]: resolved.color,
    [`--riff-ps-${line}-font-family`]: resolved.fontFamily,
    [`--riff-ps-${line}-font-weight`]: String(resolved.fontWeight),
    [`--riff-ps-${line}-font-style`]: resolved.fontStyle,
    [`--riff-ps-${line}-size-scale`]: String(resolved.sizeScale),
    [`--riff-ps-${line}-text-shadow`]: resolved.textShadow,
  };
}

/**
 * Read-only caption strip under the player. The strip follows YouTube's
 * light/dark theme; lookup cards keep the extension theme/skin and reuse the
 * same card/stack as the page-wide overlay for selections inside the strip.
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
  const [prefersDark, setPrefersDark] = useState(
    () => window.matchMedia(DARK_QUERY).matches,
  );

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setYoutubeDark(readYouTubeDark());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributeFilter: ['dark'], attributes: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    const sync = () => setPrefersDark(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const extensionTheme: ResolvedTheme = resolveTheme(
    settings.theme,
    prefersDark,
  );

  if (text.trim().length === 0) {
    return null;
  }

  const resolvedStyle = resolvePageSubtitleStyle(
    settings.style,
    settings.inVideo ? 'in-video' : 'below',
    youtubeDark ? 'dark' : 'light',
  );
  const styleVariables = {
    '--riff-ps-bg': resolvedStyle.background.background,
    '--riff-ps-vi-opacity': String(PAGE_SUBTITLE_OVERLAY_VI_OPACITY),
    ...lineVariables('en', resolvedStyle.en),
    ...lineVariables('vi', resolvedStyle.vi),
    ...(resolvedStyle.background.borderColor === null
      ? {}
      : { '--riff-ps-border': resolvedStyle.background.borderColor }),
  } as CSSProperties;

  return (
    <div
      className={cn(
        'riff-page-subtitle',
        extensionTheme === 'dark' && 'dark',
      )}
      data-theme={youtubeDark ? 'dark' : 'light'}
      data-theme-style={settings.themeStyle}
      style={styleVariables}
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
        topLayer
      />
    </div>
  );
}
