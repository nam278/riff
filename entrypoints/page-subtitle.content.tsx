/**
 * Read-only subtitle strip under the YouTube player (v1.11).
 *
 * The side panel opens one long-lived port per tab and pushes the current
 * sentence plus its translation; this script only renders. It never fetches
 * captions, drives the player or reads storage, and it lives in its own Shadow
 * DOM so YouTube cannot style the strip.
 */

import { createRoot, type Root } from 'react-dom/client';
import {
  createShadowRootUi,
  type ShadowRootContentScriptUi,
} from 'wxt/utils/content-script-ui/shadow-root';

import { PageSubtitleBar } from '@/features/page-subtitle/components/PageSubtitleBar';
import {
  PAGE_SUBTITLE_PORT,
  isPageSubtitleState,
  type PageSubtitleState,
} from '@/lib/page-subtitle';
import { parseYouTubeUrl } from '@/lib/youtube';

import '@/styles/page-subtitle.css';

export default defineContentScript({
  matches: ['*://*.youtube.com/watch*'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',
  async main(ctx) {
    let state: PageSubtitleState | null = null;
    let ui: ShadowRootContentScriptUi<Root> | null = null;
    let uiPromise: Promise<ShadowRootContentScriptUi<Root>> | null = null;
    let root: Root | null = null;
    let active = false;
    let currentPort: chrome.runtime.Port | null = null;
    let autoMounted = false;
    let keepAliveId: number | null = null;

    const currentVideoId = () => parseYouTubeUrl(location.href)?.videoId ?? null;

    const render = () => {
      if (ui !== null) {
        ui.shadowHost.style.display = state === null ? 'none' : 'block';
      }
      root?.render(<PageSubtitleBar state={state} />);
    };

    const ensureUi = async (): Promise<ShadowRootContentScriptUi<Root>> => {
      if (ui !== null) {
        return ui;
      }
      if (uiPromise === null) {
        uiPromise = createShadowRootUi<Root>(ctx, {
          name: 'riff-page-subtitle',
          position: 'inline',
          anchor: '#below',
          append: 'first',
          onMount(container, _shadow, shadowHost) {
            // WXT's shadow reset applies `all: initial !important`; set the
            // host inline so the strip is a full-width block in #below.
            shadowHost.style.display = 'block';
            shadowHost.style.width = '100%';
            shadowHost.style.margin = '0';
            root = createRoot(container);
            render();
            return root;
          },
          onRemove(mountedRoot) {
            mountedRoot?.unmount();
            root = null;
          },
        });
      }
      try {
        ui = await uiPromise;
        return ui;
      } catch (error) {
        uiPromise = null;
        throw error;
      }
    };

    const start = async () => {
      try {
        const mountedUi = await ensureUi();
        if (!active) {
          return;
        }
        if (!autoMounted) {
          mountedUi.autoMount();
          autoMounted = true;
        }
        startKeepAlive();
      } catch {
        // The next port message retries; the page stays untouched.
      }
    };

    // WXT's autoMount watches `#below` itself, but YouTube can clear the
    // container's children on SPA navigation while keeping the anchor alive.
    // Re-attach the still-live shadow host so the bar survives that path.
    const keepAttached = () => {
      if (!active || !ui?.mounted) {
        return;
      }
      const below = document.querySelector('#below');
      if (below && below.firstElementChild !== ui.shadowHost) {
        below.prepend(ui.shadowHost);
      }
    };

    const startKeepAlive = () => {
      if (keepAliveId !== null) {
        return;
      }
      keepAliveId = window.setInterval(keepAttached, 1000);
    };

    const stop = () => {
      active = false;
      currentPort = null;
      state = null;
      autoMounted = false;
      if (keepAliveId !== null) {
        window.clearInterval(keepAliveId);
        keepAliveId = null;
      }
      ui?.remove();
    };

    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== PAGE_SUBTITLE_PORT) {
        return;
      }

      currentPort = port;
      active = true;

      port.onMessage.addListener((message: unknown) => {
        if (currentPort !== port) {
          return;
        }
        if (message === null) {
          state = null;
          render();
          return;
        }
        if (!isPageSubtitleState(message)) {
          return;
        }
        // A message can be in flight across an SPA switch; never show the old
        // video's sentence on the new page.
        if (message.videoId !== currentVideoId()) {
          return;
        }
        state = message;
        render();
      });

      port.onDisconnect.addListener(() => {
        if (currentPort === port) {
          stop();
        }
      });

      void start();
    });

    // The panel sends the new video's sentence after its transcript loads.
    // Clear only when the URL points at a different video; page-data updates
    // also fire for title/metadata changes on the same video.
    const clearIfVideoChanged = () => {
      if (state !== null && state.videoId !== currentVideoId()) {
        state = null;
        render();
      }
    };
    document.addEventListener('yt-navigate-finish', clearIfVideoChanged);
    document.addEventListener('yt-page-data-updated', clearIfVideoChanged);

    ctx.onInvalidated(() => {
      if (keepAliveId !== null) {
        window.clearInterval(keepAliveId);
      }
      document.removeEventListener('yt-navigate-finish', clearIfVideoChanged);
      document.removeEventListener('yt-page-data-updated', clearIfVideoChanged);
    });
  },
});
