/**
 * Background service worker: a stateless router plus the Android transcript
 * fallback (design spec §4, §4.2, §6.1).
 *
 * It owns no durable state and no timers/keepalive. Every command re-resolves
 * its tab, so a killed worker, a moved side panel, or a second browser window
 * can never route to a stale tab.
 *
 * Event path: the content script broadcasts `LoopEvent`/`VIDEO_CHANGED` with
 * `chrome.runtime.sendMessage` and the side panel listens directly. Messages
 * whose sender has a `sender.tab` are those content-origin events; the router
 * deliberately does not forward them, otherwise every event would be delivered
 * twice.
 */

import { fetchAndroidTranscript } from '../lib/background-transcript';
import type {
  ContentVideoState,
  Msg,
  RouteError,
  TranscriptFailureReason,
  TranscriptResult,
  VideoState,
} from '../lib/messages';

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

function handleMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
): boolean | undefined {
  // Content-origin events go straight to the side panel (see file header).
  if (sender.tab) {
    return undefined;
  }

  const command = readCommand(message);
  if (!command) {
    sendResponse({ ok: false, error: 'invalid-message' } satisfies RouteError);
    return undefined;
  }

  void routeCommand(command).then(
    (response) => sendResponse(response),
    () =>
      sendResponse({ ok: false, error: 'route-failed' } satisfies RouteError),
  );
  return true;
}

const COMMAND_TYPES = new Set<Msg['type']>([
  'GET_VIDEO_STATE',
  'PLAY_RIFF',
  'STOP',
  'SET_RATE',
  'FETCH_TRANSCRIPT',
]);

function readCommand(value: unknown): Msg | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const raw = value as {
    type?: unknown;
    tabId?: unknown;
    videoId?: unknown;
  };
  if (
    typeof raw.type !== 'string' ||
    !COMMAND_TYPES.has(raw.type as Msg['type'])
  ) {
    return null;
  }
  if (raw.tabId !== undefined && typeof raw.tabId !== 'number') {
    return null;
  }
  if (
    raw.type === 'FETCH_TRANSCRIPT' &&
    (typeof raw.videoId !== 'string' || raw.videoId.length === 0)
  ) {
    return null;
  }

  return value as Msg;
}

async function routeCommand(message: Msg): Promise<unknown> {
  const tab = await resolveYouTubeTab(message.tabId);
  if (!tab.ok) {
    return tab;
  }

  if (message.type === 'GET_VIDEO_STATE') {
    return routeGetVideoState(tab.tabId, message);
  }
  if (message.type === 'FETCH_TRANSCRIPT') {
    return routeFetchTranscript(tab.tabId, message);
  }

  try {
    return await sendToTab(tab.tabId, message);
  } catch {
    return { ok: false, error: 'content-unavailable' } satisfies RouteError;
  }
}

// ---------------------------------------------------------------------------
// Tab resolution
// ---------------------------------------------------------------------------

type ResolvedTab = { ok: true; tabId: number } | RouteError;

async function resolveYouTubeTab(tabId?: number): Promise<ResolvedTab> {
  if (typeof tabId === 'number') {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (isYouTubeTabUrl(tab.url)) {
        return { ok: true, tabId };
      }
    } catch {
      // Stale tab id (window closed, tab navigated away): never send blindly.
    }
    return { ok: false, error: 'no-youtube-tab' };
  }

  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (tab && typeof tab.id === 'number' && isYouTubeTabUrl(tab.url)) {
      return { ok: true, tabId: tab.id };
    }
  } catch {
    // Treat a failed query the same as no usable YouTube tab.
  }

  return { ok: false, error: 'no-youtube-tab' };
}

function isYouTubeTabUrl(value: string | undefined): boolean {
  if (!value) {
    return false;
  }

  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      (url.hostname === 'youtube.com' || url.hostname === 'www.youtube.com')
    );
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Routing helpers
// ---------------------------------------------------------------------------

function sendToTab<T>(tabId: number, message: Msg): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response: T) => {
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

async function routeGetVideoState(
  tabId: number,
  message: Msg,
): Promise<VideoState | RouteError> {
  try {
    const state = await sendToTab<unknown>(tabId, message);
    if (!isContentVideoState(state)) {
      return { ok: false, error: 'content-unavailable' } satisfies RouteError;
    }
    return { ...state, tabId };
  } catch {
    return { ok: false, error: 'content-unavailable' } satisfies RouteError;
  }
}

function isContentVideoState(value: unknown): value is ContentVideoState {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const state = value as Record<string, unknown>;
  return (
    (state.videoId === null || typeof state.videoId === 'string') &&
    typeof state.currentTime === 'number' &&
    typeof state.duration === 'number' &&
    typeof state.paused === 'boolean' &&
    typeof state.hasVideo === 'boolean' &&
    typeof state.isLive === 'boolean' &&
    typeof state.isAd === 'boolean'
  );
}

// ---------------------------------------------------------------------------
// Transcript: content first, Android fallback second
// ---------------------------------------------------------------------------

const FALLBACK_REASONS = new Set<TranscriptFailureReason>([
  'empty-track',
  'fetch-failed',
  'no-captions',
]);

const ALL_FAILURE_REASONS = new Set<TranscriptFailureReason>([
  'no-captions',
  'blocked',
  'login-required',
  'live-unsupported',
  'empty-track',
  'parse-failed',
  'fetch-failed',
]);

async function routeFetchTranscript(
  tabId: number,
  message: Extract<Msg, { type: 'FETCH_TRANSCRIPT' }>,
): Promise<TranscriptResult | RouteError> {
  let contentResult: TranscriptResult | null = null;
  try {
    contentResult = readTranscriptResult(
      await sendToTab<unknown>(tabId, message),
    );
  } catch {
    // The tab is YouTube but the content script did not answer (extension just
    // reloaded, tab not reloaded). Surface that instead of returning captions
    // the panel could show but could never drive.
    return { ok: false, error: 'content-unavailable' } satisfies RouteError;
  }

  if (!contentResult) {
    return { ok: false, error: 'content-unavailable' } satisfies RouteError;
  }

  if (contentResult.ok) {
    return contentResult;
  }

  // Only the content script's own "could not get captions" signals fall back;
  // login/live/parse failures are definitive and must not trigger a second
  // request that would return the same answer.
  if (!FALLBACK_REASONS.has(contentResult.reason)) {
    return contentResult;
  }

  return fetchAndroidTranscript(message.videoId);
}

function readTranscriptResult(value: unknown): TranscriptResult | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const raw = value as Record<string, unknown>;
  if (
    raw.ok === true &&
    typeof raw.videoId === 'string' &&
    typeof raw.title === 'string' &&
    typeof raw.channel === 'string' &&
    typeof raw.durationMs === 'number' &&
    typeof raw.thumbnailUrl === 'string' &&
    (raw.track === 'manual' || raw.track === 'asr') &&
    typeof raw.lang === 'string' &&
    (raw.format === 'srv3' || raw.format === 'json3') &&
    Array.isArray(raw.segments) &&
    typeof raw.parserVersion === 'number'
  ) {
    return value as TranscriptResult;
  }

  if (
    raw.ok === false &&
    typeof raw.reason === 'string' &&
    ALL_FAILURE_REASONS.has(raw.reason as TranscriptFailureReason)
  ) {
    return value as TranscriptResult;
  }

  return null;
}
