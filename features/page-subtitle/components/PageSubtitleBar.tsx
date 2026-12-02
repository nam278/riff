import { useEffect, useState } from 'react';

import type { PageSubtitleState } from '@/lib/page-subtitle';

/**
 * YouTube keeps its light/dark switch as the `dark` attribute on <html>.
 * Watching it lets the strip follow the page theme even when the extension
 * theme is different.
 */
function readYouTubeDark(): boolean {
  const root = document.documentElement;
  return root.hasAttribute('dark') || root.getAttribute('dark') === 'true';
}

/**
 * Read-only caption strip inserted under the player. The side panel pushes the
 * active sentence; this component never queries the player or the transcript.
 */
export function PageSubtitleBar({ state }: { state: PageSubtitleState | null }) {
  const [dark, setDark] = useState(readYouTubeDark);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setDark(readYouTubeDark());
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributeFilter: ['dark'], attributes: true });
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', sync);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', sync);
    };
  }, []);

  if (!state) {
    return null;
  }

  return (
    <section
      aria-label="Phụ đề Riff"
      className="riff-page-subtitle"
      data-theme={dark ? 'dark' : 'light'}
      lang="en"
    >
      <div className="riff-page-subtitle__inner">
        <p className="riff-page-subtitle__en">{state.text}</p>
        {state.translation ? (
          <p className="riff-page-subtitle__vi" lang="vi">
            {state.translation}
          </p>
        ) : null}
      </div>
    </section>
  );
}
