/**
 * In-page panel host (v1.24, issue #91).
 *
 * The Chrome side panel's exact app is embedded on YouTube watch pages as a
 * fixed right drawer. This content script owns only the host around it: a
 * closed shadow root, a slim chrome row with a close button, a left-edge
 * resize handle, and the `sidepanel.html` iframe. It never reads or drives the
 * player and never touches `#movie_player` / `#below`.
 *
 * Mounting is explicit: the background routes an `OPEN_IN_PAGE_PANEL` only
 * after the learner chose it. Page loads, SPA navigation and settings changes
 * never mount. Leaving `/watch` unmounts; returning waits for another open.
 * Ads do not unmount. The surface/width slice comes from the background
 * because content scripts cannot read the trusted storage area; the worker's
 * `chrome.storage.onChanged` listener broadcasts it.
 */

import {
  DEFAULT_IN_PAGE_PANEL_WIDTH,
  IN_PAGE_PANEL_SETTINGS_REQUEST,
  IN_PAGE_PANEL_WIDTH_MAX,
  IN_PAGE_PANEL_WIDTH_MIN,
  clampInPagePanelWidth,
  createInPagePanelHostState,
  decideInPagePanelMount,
  isInPagePanelSettingsMessage,
  isInPagePanelSettingsResponse,
  reduceInPagePanelHost,
  resolveInPagePanelHostTheme,
  type InPagePanelHostEvent,
  type InPagePanelHostState,
  type InPagePanelSettings,
} from '../lib/in-page-panel';
import type { CommandResponse } from '../lib/messages';

const NAVIGATION_POLL_MS = 1_000;
const WIDTH_WRITE_DEBOUNCE_MS = 300;
const KEYBOARD_RESIZE_STEP = 16;
const SETTINGS_ATTEMPTS = 3;
const SETTINGS_RETRY_MS = 200;
const PANEL_PATH = 'sidepanel.html?surface=in-page';
const HOST_ATTRIBUTE = 'data-riff-in-page-panel';
const Z_INDEX = '2147483646';

type HostElements = {
  container: HTMLDivElement;
  iframe: HTMLIFrameElement;
  handle: HTMLDivElement;
};

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    // A previous extension instance can leave its fixed host behind after a
    // reload; remove it before this instance starts. Only our host is touched.
    document.querySelector(`[${HOST_ATTRIBUTE}]`)?.remove();

    let state: InPagePanelHostState = createInPagePanelHostState();
    let lastSettings: InPagePanelSettings | null = null;
    let width = DEFAULT_IN_PAGE_PANEL_WIDTH;
    let host: HostElements | null = null;
    let dragging: {
      pointerId: number;
      startX: number;
      startWidth: number;
    } | null = null;
    let pendingWidth: number | null = null;
    let widthTimer: number | null = null;
    let lastHref = location.href;
    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyWidth = (next: number): void => {
      width = clampInPagePanelWidth(next);
      host?.container.style.setProperty(
        '--riff-in-page-panel-width',
        `${width}px`,
      );
      host?.handle.setAttribute('aria-valuenow', String(width));
    };

    // The host chrome lives outside the iframe, so it cannot inherit the app's
    // tokens. Mirror the extension theme onto the gutter/bar instead of
    // keeping the old hardcoded dark strip next to a light panel.
    const applyHostTheme = (): void => {
      if (host === null || lastSettings === null) {
        return;
      }
      const theme = resolveInPagePanelHostTheme(
        lastSettings.theme,
        lastSettings.themeStyle,
        darkQuery.matches,
      );
      const { container } = host;
      container.dataset.riffTheme = theme.mode;
      container.dataset.riffThemeStyle = theme.style;
      container.style.setProperty('--riff-host-bg', theme.background);
      container.style.setProperty('--riff-host-fg', theme.foreground);
      container.style.setProperty('--riff-host-accent', theme.accent);
      container.style.setProperty('--riff-host-shadow', theme.shadow);
    };

    const sendWidth = (value: number): void => {
      try {
        const result = chrome.runtime.sendMessage({
          type: 'SET_IN_PAGE_PANEL_WIDTH',
          width: value,
        }) as Promise<unknown> | undefined;
        if (result && typeof result.catch === 'function') {
          void result.catch(() => {
            // The remembered width is best-effort; unmount still succeeds.
          });
        }
      } catch {
        // Extension context invalidated mid-drag.
      }
    };

    const flushWidthWrite = (): void => {
      if (widthTimer !== null) {
        window.clearTimeout(widthTimer);
        widthTimer = null;
      }
      const value = pendingWidth;
      pendingWidth = null;
      if (value !== null) {
        sendWidth(value);
      }
    };

    const scheduleWidthWrite = (): void => {
      pendingWidth = width;
      if (widthTimer !== null) {
        window.clearTimeout(widthTimer);
      }
      widthTimer = window.setTimeout(flushWidthWrite, WIDTH_WRITE_DEBOUNCE_MS);
    };

    const destroy = (): void => {
      // Persist a drag that ended right before close/navigation.
      flushWidthWrite();
      dragging = null;
      host?.container.remove();
      host = null;
    };

    const reduce = (event: InPagePanelHostEvent): void => {
      state = reduceInPagePanelHost(state, event);
    };

    const handlePointerDown = (event: PointerEvent): void => {
      if (!host || event.button !== 0) {
        return;
      }
      event.preventDefault();
      try {
        host.handle.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is an enhancement; dragging still works without it.
      }
      dragging = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startWidth: width,
      };
    };

    const handlePointerMove = (event: PointerEvent): void => {
      if (!dragging || event.pointerId !== dragging.pointerId) {
        return;
      }
      // The panel is docked right: moving the pointer left widens it.
      applyWidth(dragging.startWidth + (dragging.startX - event.clientX));
      scheduleWidthWrite();
    };

    const endPointerDrag = (event: PointerEvent): void => {
      if (!dragging || event.pointerId !== dragging.pointerId) {
        return;
      }
      dragging = null;
      try {
        host?.handle.releasePointerCapture(event.pointerId);
      } catch {
        // Capture already released or lost.
      }
      flushWidthWrite();
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      let next: number | null = null;
      switch (event.key) {
        case 'ArrowLeft':
          next = width + KEYBOARD_RESIZE_STEP;
          break;
        case 'ArrowRight':
          next = width - KEYBOARD_RESIZE_STEP;
          break;
        case 'Home':
          next = IN_PAGE_PANEL_WIDTH_MIN;
          break;
        case 'End':
          next = IN_PAGE_PANEL_WIDTH_MAX;
          break;
        default:
          return;
      }
      event.preventDefault();
      applyWidth(next);
      scheduleWidthWrite();
    };

    const mount = (): void => {
      if (host !== null) {
        applyWidth(width);
        return;
      }

      const container = document.createElement('div');
      container.setAttribute(HOST_ATTRIBUTE, '');
      container.style.setProperty('--riff-in-page-panel-width', `${width}px`);

      const shadow = container.attachShadow({ mode: 'closed' });

      const style = document.createElement('style');
      style.textContent = HOST_STYLES;

      const bar = document.createElement('div');
      bar.className = 'bar';

      const brand = document.createElement('span');
      brand.className = 'brand';
      brand.textContent = 'Riff';

      const closeButton = document.createElement('button');
      closeButton.type = 'button';
      closeButton.className = 'close';
      closeButton.setAttribute('aria-label', 'Đóng panel');
      closeButton.textContent = '\u00d7';

      const iframe = document.createElement('iframe');
      iframe.id = 'riff-in-page-panel-frame';
      iframe.src = chrome.runtime.getURL(PANEL_PATH);
      // Cross-origin iframes get neither the mic nor the Translator API by
      // default; without `translator` here `Translator.availability()`
      // silently reports `unavailable` and on-device translation looks broken.
      iframe.allow = 'microphone; translator';
      iframe.title = 'Riff — panel luyện';

      const handle = document.createElement('div');
      handle.className = 'handle';
      handle.tabIndex = 0;
      handle.setAttribute('role', 'separator');
      handle.setAttribute('aria-orientation', 'vertical');
      handle.setAttribute('aria-label', 'Kéo để đổi bề rộng panel');
      handle.setAttribute('aria-controls', 'riff-in-page-panel-frame');
      handle.setAttribute('aria-valuemin', String(IN_PAGE_PANEL_WIDTH_MIN));
      handle.setAttribute('aria-valuemax', String(IN_PAGE_PANEL_WIDTH_MAX));
      handle.setAttribute('aria-valuenow', String(width));

      bar.append(brand, closeButton);
      shadow.append(style, bar, iframe, handle);

      closeButton.addEventListener('click', () => {
        reduce({ type: 'close' });
        destroy();
      });
      handle.addEventListener('pointerdown', handlePointerDown);
      handle.addEventListener('pointermove', handlePointerMove);
      handle.addEventListener('pointerup', endPointerDrag);
      handle.addEventListener('pointercancel', endPointerDrag);
      handle.addEventListener('lostpointercapture', endPointerDrag);
      handle.addEventListener('keydown', handleKeyDown);

      (document.body ?? document.documentElement).append(container);
      host = { container, iframe, handle };
      applyWidth(width);
      applyHostTheme();

      // An explicit open is a user action; hand keyboard focus to the panel.
      window.requestAnimationFrame(() => {
        if (host?.container === container) {
          iframe.focus();
        }
      });
    };

    const requestSettings = async (): Promise<InPagePanelSettings | null> => {
      for (let attempt = 0; attempt < SETTINGS_ATTEMPTS; attempt += 1) {
        try {
          const response: unknown = await chrome.runtime.sendMessage(
            IN_PAGE_PANEL_SETTINGS_REQUEST,
          );
          if (isInPagePanelSettingsResponse(response) && response.ok) {
            return response.settings;
          }
        } catch {
          // The worker may still be starting; retry briefly.
        }
        if (attempt < SETTINGS_ATTEMPTS - 1) {
          await delay(SETTINGS_RETRY_MS);
        }
      }
      return null;
    };

    const applySettings = (next: InPagePanelSettings): void => {
      lastSettings = next;
      // A broadcast can arrive mid-drag (the worker echoes our own debounced
      // width); the pointer owns the visual width until it is released.
      if (dragging === null) {
        width = next.width;
      }

      if (host === null) {
        // Settings can close nothing yet, and they never open the panel.
        reduce({ type: 'surface-change', surface: next.surface });
        return;
      }

      applyHostTheme();
      reduce({ type: 'surface-change', surface: next.surface });
      if (!state.mounted) {
        destroy();
        return;
      }
      if (dragging === null) {
        applyWidth(next.width);
      }
    };

    const handleOpen = async (): Promise<CommandResponse> => {
      const next = await requestSettings();
      if (next === null) {
        return { ok: false, error: 'settings-unavailable' };
      }
      lastSettings = next;
      width = next.width;

      const decision = decideInPagePanelMount({
        explicitOpen: true,
        surface: next.surface,
        url: location.href,
      });
      reduce({
        type: 'explicit-open',
        surface: next.surface,
        url: location.href,
      });

      if (!decision.mount) {
        destroy();
        return { ok: false, error: decision.reason };
      }

      mount();
      return { ok: true };
    };

    const handleNavigate = (): void => {
      const url = location.href;
      if (url === lastHref) {
        return;
      }
      lastHref = url;

      const wasMounted = state.mounted;
      reduce({ type: 'navigate', url });
      if (wasMounted && !state.mounted) {
        destroy();
      }
    };

    const handleRuntimeMessage = (
      message: unknown,
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void,
    ): boolean | undefined => {
      if (isInPagePanelSettingsMessage(message)) {
        applySettings(message.settings);
        return undefined;
      }

      if (!isRecord(message) || typeof message.type !== 'string') {
        return undefined;
      }

      switch (message.type) {
        case 'OPEN_IN_PAGE_PANEL':
          void handleOpen().then(sendResponse);
          return true;
        case 'CLOSE_IN_PAGE_PANEL':
          reduce({ type: 'close' });
          destroy();
          sendResponse({ ok: true } satisfies CommandResponse);
          return undefined;
        default:
          return undefined;
      }
    };

    chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    document.addEventListener('yt-navigate-finish', handleNavigate);
    document.addEventListener('yt-page-data-updated', handleNavigate);
    const handleSystemTheme = (): void => applyHostTheme();
    darkQuery.addEventListener('change', handleSystemTheme);
    // `yt-navigate-finish` covers normal SPA moves; the poll catches anything
    // YouTube dispatches late or not at all. Ads keep the same URL.
    const navigationPoll = window.setInterval(
      handleNavigate,
      NAVIGATION_POLL_MS,
    );

    ctx.onInvalidated(() => {
      window.clearInterval(navigationPoll);
      chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
      document.removeEventListener('yt-navigate-finish', handleNavigate);
      document.removeEventListener('yt-page-data-updated', handleNavigate);
      darkQuery.removeEventListener('change', handleSystemTheme);
      state = createInPagePanelHostState();
      destroy();
    });
  },
});

const HOST_STYLES = `
:host {
  --riff-host-bg: #0f0f0f;
  --riff-host-fg: #fff;
  --riff-host-accent: #3ea6ff;
  --riff-host-shadow: rgba(0, 0, 0, 0.35);
  position: fixed !important;
  top: 0 !important;
  right: 0 !important;
  bottom: auto !important;
  left: auto !important;
  width: var(--riff-in-page-panel-width, ${DEFAULT_IN_PAGE_PANEL_WIDTH}px) !important;
  height: 100vh !important;
  height: 100dvh !important;
  z-index: ${Z_INDEX} !important;
  display: flex !important;
  flex-direction: column !important;
  box-sizing: border-box !important;
  padding-left: 8px !important;
  background: var(--riff-host-bg) !important;
  color: var(--riff-host-fg) !important;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif !important;
  box-shadow: -8px 0 24px var(--riff-host-shadow) !important;
}
.bar {
  flex: 0 0 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 6px 0 6px;
}
.brand {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.72;
  user-select: none;
}
.close {
  appearance: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 20px;
  line-height: 1;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.close:hover {
  background: color-mix(in srgb, var(--riff-host-fg) 14%, transparent);
}
.close:focus-visible,
.handle:focus-visible {
  outline: 2px solid var(--riff-host-accent);
  outline-offset: 2px;
}
iframe {
  flex: 1 1 auto;
  width: 100%;
  min-height: 0;
  border: 0;
  background: transparent;
}
.handle {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 8px;
  cursor: ew-resize;
  touch-action: none;
  background: color-mix(in srgb, var(--riff-host-fg) 8%, transparent);
}
.handle::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 3px;
  width: 2px;
  height: 48px;
  transform: translateY(-50%);
  border-radius: 1px;
  background: color-mix(in srgb, var(--riff-host-fg) 38%, transparent);
}
.handle:hover::after,
.handle:focus-visible::after {
  background: var(--riff-host-accent);
}
`;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
