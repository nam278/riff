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
  readTranscriptResult,
  routeMessage,
  type RouterPorts,
} from '../lib/background-router';
import {
  clampInPagePanelWidth,
  isInPagePanelSettingsRequest,
  isInPagePanelWidthRequest,
  pickInPagePanelSettings,
  sameInPagePanelSettings,
  type InPagePanelSettings,
  type InPagePanelSettingsMessage,
} from '../lib/in-page-panel';
import {
  LookupError,
  LookupGlossError,
  isLookupAiGlossRequest,
  isLookupDictionaryRequest,
  lookupDictionary,
  type LookupAiGlossResponse,
  type LookupDictionaryResponse,
} from '../lib/lookup';
import {
  isLookupSettingsRequest,
  lookupAiSignature,
  pickPageLookupSettings,
  samePageLookupSettings,
  type LookupSettingsMessage,
  type PageLookupSettings,
} from '../lib/lookup-settings';
import type { Msg, RouteError } from '../lib/messages';
import {
  isPageSubtitleAiBatchRequest,
  isPageSubtitleAiRequest,
  isPageSubtitleSettingsRequest,
  isPageSubtitleTranscriptRequest,
  pickPageSubtitleSettings,
  samePageSubtitleSettings,
  type PageSubtitleSettings,
  type PageSubtitleSettingsMessage,
} from '../lib/page-subtitle';
import {
  getRiffStorage,
  isAiKeyStorageKey,
  isAiTranslationKey,
} from '../lib/storage';
import { invalidateAiTranslationCacheMemory } from '../features/translation/ai-translation-cache';
import {
  lookupGlossWithAi,
  translatePageSubtitleBatchWithAi,
  translatePageSubtitleWithAi,
} from './background/ai-translation';

let lastLookupSettings: PageLookupSettings | null = null;
let lastPageSubtitleSettings: PageSubtitleSettings | null = null;
let lastInPagePanelSettings: InPagePanelSettings | null = null;
let settingsBroadcastChain: Promise<void> = Promise.resolve();

export default defineBackground(() => {
  // The toolbar icon owns the settings popup (v1.22), so it must not also
  // toggle the side panel. Keep the behavior explicitly off so a value stored
  // by an older build cannot steal the action click.
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: false })
    .catch((error: unknown) =>
      console.error('Failed to set side panel behavior', error),
    );

  chrome.runtime.onMessage.addListener(handleMessage);

  // Page lookup and the standalone page-subtitle strip cannot read the trusted
  // storage area. Relay the slices they need whenever the index changes, and
  // skip broadcasts that do not touch those settings (video saves also rewrite
  // the index).
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') {
      return;
    }
    // The panel owns the clear/delete actions; drop this worker's session
    // cache so an in-flight response cannot re-seed a cleared document.
    const removedAiCache = Object.entries(changes).some(
      ([key, change]) =>
        isAiTranslationKey(key) && change.newValue === undefined,
    );
    if (removedAiCache) {
      invalidateAiTranslationCacheMemory();
    }
    // An AI key changes the page lookup gloss/cache signature without
    // rewriting the index, so it must relay the settings slices too.
    const changedAiKey = Object.keys(changes).some((key) =>
      isAiKeyStorageKey(key),
    );
    if (!changes.index && !changedAiKey) {
      return;
    }
    settingsBroadcastChain = settingsBroadcastChain.then(
      broadcastSettings,
      broadcastSettings,
    );
  });
});

async function broadcastSettings(): Promise<void> {
  await Promise.all([
    broadcastLookupSettings(),
    broadcastPageSubtitleSettings(),
    broadcastInPagePanelSettings(),
  ]);
}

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
  // Page lookups fetch the dictionary from here: a content script's fetch
  // inherits the host page's CSP, which can block the API host on strict sites.
  if (isLookupDictionaryRequest(message)) {
    void lookupDictionary(message.text).then(
      (dictionary) =>
        sendResponse({
          ok: true,
          dictionary,
        } satisfies LookupDictionaryResponse),
      (error: unknown) =>
        sendResponse({
          ok: false,
          error: error instanceof LookupError ? error.code : 'failed',
        } satisfies LookupDictionaryResponse),
    );
    return true;
  }

  // AI gloss runs in the background because the key must never enter a page
  // content script. The content script already checked on-device availability
  // and only asks for AI when the explicit/preferred source chose it.
  if (isLookupAiGlossRequest(message)) {
    void lookupGlossWithAi(message.text).then(
      (translation) =>
        sendResponse({
          ok: true,
          translation,
        } satisfies LookupAiGlossResponse),
      (error: unknown) =>
        sendResponse({
          ok: false,
          error:
            error instanceof LookupGlossError ? error.kind : 'failed',
        } satisfies LookupAiGlossResponse),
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

  // The in-page panel host cannot read the trusted storage area. It asks for
  // the surface/width slice on an explicit open and follows the broadcast
  // fired by the worker's storage.onChanged listener.
  if (isInPagePanelSettingsRequest(message)) {
    void readInPagePanelSettings().then(
      (settings) => sendResponse({ ok: true, settings }),
      () => sendResponse({ ok: false, error: 'unavailable' }),
    );
    return true;
  }

  // The host clamps before sending; this boundary clamps again so a malformed
  // content script can never persist an out-of-range width.
  if (isInPagePanelWidthRequest(message)) {
    void getRiffStorage()
      .updateSettings({
        inPagePanelWidth: clampInPagePanelWidth(message.width),
      })
      .then(
        () => sendResponse({ ok: true }),
        () => sendResponse({ ok: false, error: 'unavailable' }),
      );
    return true;
  }

  // The standalone page-subtitle strip owns its own transcript/translation
  // loop. It asks for the same settings slice and routes caption fetches
  // through the background so the sender tab and Android fallback are kept.
  if (isPageSubtitleSettingsRequest(message)) {
    void readPageSubtitleSettings().then(
      (settings) => sendResponse({ ok: true, settings }),
      () => sendResponse({ ok: false, error: 'unavailable' }),
    );
    return true;
  }

  if (isPageSubtitleTranscriptRequest(message)) {
    const tabId = sender.tab?.id;
    if (tabId === undefined) {
      sendResponse({ ok: false, error: 'no-tab' });
      return undefined;
    }
    const request: Msg = {
      type: 'FETCH_TRANSCRIPT',
      tabId,
      videoId: message.videoId,
      ...(message.translateTo === 'vi'
        ? { translateTo: 'vi' as const }
        : {}),
      ...(message.preferNativeVi === true
        ? { preferNativeVi: true as const }
        : {}),
    };
    void routeMessage(request, ports).then(
      (response) => {
        const result = readTranscriptResult(response);
        if (result !== null) {
          sendResponse({ ok: true, result });
        } else {
          sendResponse({ ok: false, error: 'transcript-unavailable' });
        }
      },
      () => sendResponse({ ok: false, error: 'route-failed' }),
    );
    return true;
  }

  // AI translation lives here because the content script cannot read the key
  // and YouTube's CSP can block the provider request.
  if (isPageSubtitleAiBatchRequest(message)) {
    void translatePageSubtitleBatchWithAi(
      message.videoId,
      message.targets,
    ).then(
      (translations) =>
        translations === null
          ? sendResponse({ ok: false, error: 'ai-failed' })
          : sendResponse({ ok: true, translations }),
      () => sendResponse({ ok: false, error: 'ai-failed' }),
    );
    return true;
  }

  if (isPageSubtitleAiRequest(message)) {
    void translatePageSubtitleWithAi(
      message.videoId,
      message.text,
      message.context,
    ).then(
      (translation) => sendResponse({ ok: true, translation }),
      () => sendResponse({ ok: false, error: 'ai-failed' }),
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

async function readAiSignature(
  settings: Parameters<typeof lookupAiSignature>[0],
): Promise<string> {
  let keyConfigured = false;
  try {
    keyConfigured =
      (await getRiffStorage().getAiKey(settings.aiProvider)) !== null;
  } catch {
    // Treat an unreadable key as absent; lookup reports the actionable hint.
  }
  return lookupAiSignature(settings, keyConfigured);
}

async function readLookupSettings(): Promise<PageLookupSettings> {
  const index = await getRiffStorage().getIndex();
  return pickPageLookupSettings(
    index.settings,
    await readAiSignature(index.settings),
  );
}

async function readPageSubtitleSettings(): Promise<PageSubtitleSettings> {
  const index = await getRiffStorage().getIndex();
  return pickPageSubtitleSettings(
    index.settings,
    await readAiSignature(index.settings),
  );
}

async function readInPagePanelSettings(): Promise<InPagePanelSettings> {
  const index = await getRiffStorage().getIndex();
  return pickInPagePanelSettings(index.settings);
}

async function broadcastInPagePanelSettings(): Promise<void> {
  try {
    const settings = await readInPagePanelSettings();
    if (
      lastInPagePanelSettings !== null &&
      sameInPagePanelSettings(lastInPagePanelSettings, settings)
    ) {
      return;
    }
    lastInPagePanelSettings = settings;

    const message: InPagePanelSettingsMessage = {
      type: 'IN_PAGE_PANEL_SETTINGS_CHANGED',
      settings,
    };
    const tabs = await chrome.tabs.query({});
    await Promise.all(
      tabs.map(async (tab) => {
        if (typeof tab.id !== 'number' || !isYouTubeUrl(tab.url)) {
          return;
        }
        try {
          await chrome.tabs.sendMessage(tab.id, message);
        } catch {
          // The tab has no in-page host or is already gone.
        }
      }),
    );
  } catch {
    // A transient storage/tab error must not break the next index change.
  }
}

async function broadcastPageSubtitleSettings(): Promise<void> {
  try {
    const settings = await readPageSubtitleSettings();
    if (
      lastPageSubtitleSettings !== null &&
      samePageSubtitleSettings(lastPageSubtitleSettings, settings)
    ) {
      return;
    }
    lastPageSubtitleSettings = settings;

    const message: PageSubtitleSettingsMessage = {
      type: 'PAGE_SUBTITLE_SETTINGS_CHANGED',
      settings,
    };
    const tabs = await chrome.tabs.query({});
    await Promise.all(
      tabs.map(async (tab) => {
        if (typeof tab.id !== 'number' || !isYouTubeUrl(tab.url)) {
          return;
        }
        try {
          await chrome.tabs.sendMessage(tab.id, message);
        } catch {
          // The tab has no page-subtitle content script or is already gone.
        }
      }),
    );
  } catch {
    // A transient storage/tab error must not break the next index change.
  }
}

function isYouTubeUrl(url: string | undefined): boolean {
  return typeof url === 'string' && /^https?:\/\/(?:[^/]+\.)?youtube\.com\//.test(url);
}

async function broadcastLookupSettings(): Promise<void> {
  try {
    const settings = await readLookupSettings();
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
