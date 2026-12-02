/**
 * Page-wide lookup UI (v1.5). It lives in its own Shadow DOM so the host page
 * cannot style the card and the card cannot leak styles into the page.
 */

import { createRoot } from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';

import { PageLookupOverlay } from '@/components/PageLookupOverlay';
import { getRiffStorage } from '@/lib/storage';

import '@/styles/page-lookup.css';

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',
  async main(ctx) {
    if (!document.body) {
      return;
    }

    let mounted = false;
    const mount = async () => {
      if (mounted) {
        return;
      }
      mounted = true;
      try {
        const ui = await createShadowRootUi(ctx, {
          name: 'riff-page-lookup',
          position: 'overlay',
          zIndex: 2_147_483_647,
          anchor: 'body',
          onMount(container, _shadow, host) {
            const root = createRoot(container);
            root.render(<PageLookupOverlay host={host} />);
            return root;
          },
          onRemove(root) {
            root?.unmount();
          },
        });
        ui.mount();
      } catch {
        mounted = false;
      }
    };

    const enabled = (settings: {
      lookupEnabled: boolean;
      lookupPage: boolean;
    }) => settings.lookupEnabled && settings.lookupPage;

    const initial = await getRiffStorage()
      .getIndex()
      .catch(() => null);
    if (initial !== null && enabled(initial.settings)) {
      await mount();
    }

    // Let a settings toggle take effect on already-open pages without a reload.
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes.index) {
        return;
      }
      void getRiffStorage()
        .getIndex()
        .then((index) => {
          if (enabled(index.settings)) {
            void mount();
          }
        })
        .catch(() => {
          // Keep the current state if storage is temporarily unavailable.
        });
    });
  },
});
