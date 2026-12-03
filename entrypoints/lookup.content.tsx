/**
 * Page-wide lookup UI (v1.5). It lives in its own Shadow DOM so the host page
 * cannot style the card and the card cannot leak styles into the page.
 *
 * The content script cannot read `chrome.storage.local` (the storage area is
 * restricted to trusted extension contexts), so the background sends the
 * lookup settings over runtime messages.
 */

import { createRoot, type Root } from 'react-dom/client';
import {
  createShadowRootUi,
  type ShadowRootContentScriptUi,
} from 'wxt/utils/content-script-ui/shadow-root';

import { PageLookupOverlay } from '@/features/lookup/components/PageLookupOverlay';
import {
  LOOKUP_SETTINGS_REQUEST,
  isLookupSettingsMessage,
  isLookupSettingsResponse,
  isPageLookupEnabled,
  pickPageLookupSettings,
  type PageLookupSettings,
} from '@/lib/lookup-settings';
import { DEFAULT_SETTINGS } from '@/lib/storage';

import '@/styles/page-lookup.css';

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',
  async main(ctx) {
    if (!document.body) {
      return;
    }

    let settings = pickPageLookupSettings(DEFAULT_SETTINGS);
    let ui: ShadowRootContentScriptUi<Root> | null = null;
    let uiPromise: Promise<ShadowRootContentScriptUi<Root>> | null = null;
    let root: Root | null = null;
    let shadowRoot: ShadowRoot | null = null;
    let mounted = false;
    let renderVersion = 0;

    const render = () => {
      root?.render(
        <PageLookupOverlay
          ignoreSelector="[data-riff-page-subtitle]"
          settings={settings}
          shadowRoot={shadowRoot}
        />,
      );
    };

    const ensureUi = async () => {
      if (ui !== null) {
        return ui;
      }
      if (uiPromise === null) {
        uiPromise = createShadowRootUi<Root>(ctx, {
          name: 'riff-page-lookup',
          position: 'overlay',
          zIndex: 2_147_483_647,
          anchor: 'body',
          onMount(container, shadow) {
            shadowRoot = shadow;
            root = createRoot(container);
            render();
            return root;
          },
          onRemove(mountedRoot) {
            // Unmount before WXT clears the container. Leaving the tree alive
            // keeps its document listeners and would let lookups continue
            // after the learner opts out.
            mountedRoot?.unmount();
            root = null;
            shadowRoot = null;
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

    const applySettings = async (next: PageLookupSettings) => {
      settings = next;
      const version = ++renderVersion;

      if (!isPageLookupEnabled(next)) {
        if (mounted) {
          ui?.remove();
          mounted = false;
        }
        return;
      }

      try {
        const mountedUi = await ensureUi();
        if (version !== renderVersion) {
          return;
        }
        if (!mounted) {
          mountedUi.mount();
          mounted = true;
          return;
        }
        render();
      } catch {
        // The next settings update retries; the page stays untouched.
      }
    };

    const requestSettings = async (): Promise<PageLookupSettings | null> => {
      try {
        const response: unknown = await chrome.runtime.sendMessage(
          LOOKUP_SETTINGS_REQUEST,
        );
        return isLookupSettingsResponse(response) && response.ok
          ? response.settings
          : null;
      } catch {
        return null;
      }
    };

    chrome.runtime.onMessage.addListener((message: unknown) => {
      if (isLookupSettingsMessage(message)) {
        void applySettings(message.settings);
      }
    });

    const initial = await requestSettings();
    if (initial !== null) {
      await applySettings(initial);
    }
  },
});
