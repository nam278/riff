/**
 * Background service worker: thin chrome wiring around the pure router
 * (design spec §4, §4.2, §6.1).
 *
 * It owns no durable state and no timers/keepalive. `lib/background-router`
 * re-resolves the tab for every command and `lib/background-transcript` owns
 * the Android fallback request.
 *
 * Event path: the content script broadcasts `LoopEvent`/`VIDEO_CHANGED` with
 * `chrome.runtime.sendMessage` and the side panel listens directly. Only
 * messages that actually match a `LoopEvent` shape and carry `sender.tab` are
 * skipped here; commands or unknown tab messages still route, so nothing is
 * silently dropped.
 */

import { fetchAndroidTranscript } from '../lib/background-transcript';
import {
  isContentEvent,
  isMicPermissionMessage,
  routeMessage,
  type RouterPorts,
} from '../lib/background-router';
import type { Msg, RouteError } from '../lib/messages';

export default defineBackground(() => {
  // Open the side panel when the toolbar icon is clicked. The MV3 worker can
  // be killed at any time, so this only registers browser-level behavior.
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) =>
      console.error('Failed to set side panel behavior', error),
    );

  chrome.runtime.onMessage.addListener(handleMessage);
});

const ports: RouterPorts = {
  getTab: (tabId) => chrome.tabs.get(tabId),
  queryActiveTab: async () => {
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    return tab ? { id: tab.id, url: tab.url } : undefined;
  },
  sendToTab,
  fetchFallback: fetchAndroidTranscript,
};

function handleMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
): boolean | undefined {
  // Extension pages (mic-permission) broadcast results the side panel listens
  // for directly; there is nothing for the router to route or reject.
  if (isMicPermissionMessage(message)) {
    return undefined;
  }

  // Content-origin events go straight to the side panel (see file header).
  if (isContentEvent(Boolean(sender.tab), message)) {
    return undefined;
  }

  void routeMessage(message, ports).then(
    (response) => sendResponse(response),
    () =>
      sendResponse({ ok: false, error: 'route-failed' } satisfies RouteError),
  );
  return true;
}

function sendToTab(tabId: number, message: Msg): Promise<unknown> {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response?: unknown) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      if (typeof response === 'undefined') {
        reject(new Error('empty-response'));
        return;
      }
      resolve(response);
    });
  });
}
