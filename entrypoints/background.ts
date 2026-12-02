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
import {
  LookupError,
  isLookupRequest,
  lookupText,
  type LookupResponse,
} from '../lib/lookup';
import {
  isLookupSettingsRequest,
  pickPageLookupSettings,
  samePageLookupSettings,
  type LookupSettingsMessage,
  type PageLookupSettings,
} from '../lib/lookup-settings';
import type { Msg, RouteError } from '../lib/messages';
import { getRiffStorage } from '../lib/storage';

let lastLookupSettings: PageLookupSettings | null = null;
let settingsBroadcastChain: Promise<void> = Promise.resolve();

export default defineBackground(() => {
  // Open the side panel when the toolbar icon is clicked. The MV3 worker can
  // be killed at any time, so this only registers browser-level behavior.
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) =>
      console.error('Failed to set side panel behavior', error),
    );

  chrome.runtime.onMessage.addListener(handleMessage);

  // Page lookup content scripts cannot read the trusted storage area. Relay
  // the slice they need whenever the index changes, and skip broadcasts that
  // do not touch lookup/theme settings (video saves also rewrite the index).
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes.index) {
      return;
    }
    settingsBroadcastChain = settingsBroadcastChain.then(
      broadcastLookupSettings,
      broadcastLookupSettings,
    );
  });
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
  // Page lookups fetch from here: a content script's fetch inherits the host
  // page's CSP, which can block both API hosts on strict sites.
  if (isLookupRequest(message)) {
    void lookupText(message.text).then(
      (result) => sendResponse({ ok: true, result } satisfies LookupResponse),
      (error: unknown) =>
        sendResponse({
          ok: false,
          error: error instanceof LookupError ? error.code : 'failed',
        } satisfies LookupResponse),
    );
    return true;
  }

  // The page-wide lookup content script asks for the settings slice it cannot
  // read directly; this is a background concern, not a tab command.
  if (isLookupSettingsRequest(message)) {
    void readLookupSettings().then(
      (settings) => sendResponse({ ok: true, settings }),
      () => sendResponse({ ok: false, error: 'unavailable' }),
    );
    return true;
  }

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

async function readLookupSettings(): Promise<PageLookupSettings> {
  const index = await getRiffStorage().getIndex();
  const settings = pickPageLookupSettings(index.settings);
  lastLookupSettings = settings;
  return settings;
}

async function broadcastLookupSettings(): Promise<void> {
  try {
    const settings = pickPageLookupSettings(
      (await getRiffStorage().getIndex()).settings,
    );
    if (
      lastLookupSettings !== null &&
      samePageLookupSettings(lastLookupSettings, settings)
    ) {
      return;
    }
    lastLookupSettings = settings;

    const message: LookupSettingsMessage = {
      type: 'LOOKUP_SETTINGS_CHANGED',
      settings,
    };
    const tabs = await chrome.tabs.query({});
    await Promise.all(
      tabs.map(async (tab) => {
        if (typeof tab.id !== 'number') {
          return;
        }
        try {
          await chrome.tabs.sendMessage(tab.id, message);
        } catch {
          // The tab has no lookup content script or is already gone.
        }
      }),
    );
  } catch {
    // A transient storage/tab error must not break the next index change.
  }
}
