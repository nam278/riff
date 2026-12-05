/**
 * Pure background message router (design spec §4, §5, §6.1).
 *
 * Stateless: every command re-resolves its tab, so a killed worker, a moved
 * panel, or a second window can never route to a stale tab. This module imports
 * no `chrome.*`; `entrypoints/background.ts` supplies the chrome adapters and
 * Vitest exercises it with fake ports.
 *
 * Event path: the content script broadcasts `LoopEvent`s and the side panel
 * listens directly. A `sender.tab` message is ignored only when it actually
 * matches a `LoopEvent` shape; commands or unknown messages from a tab still
 * route (or get `invalid-message`) instead of being silently dropped.
 */

import type {
  CommandResponse,
  ContentVideoState,
  LoopEvent,
  LoopStopReason,
  MicPermissionMessage,
  Msg,
  RouteError,
  RouteResponse,
  TranscriptFailureReason,
  TranscriptResult,
  VideoState,
} from './messages';
import { isYouTubeWatchUrl } from './youtube';

/** The slice of `chrome.tabs.Tab` the router needs. */
export type RouterTab = { id?: number; url?: string };

/**
 * Browser effects injected by `entrypoints/background.ts`. `sendToTab` must
 * reject for a dead content script or an empty response; the router maps that
 * to `content-unavailable`.
 */
export type RouterPorts = {
  getTab: (tabId: number) => Promise<RouterTab | undefined>;
  queryActiveTab: () => Promise<RouterTab | undefined>;
  sendToTab: (tabId: number, message: Msg) => Promise<unknown>;
  fetchFallback: (
    videoId: string,
    options?: { translateTo?: 'vi'; preferNativeVi?: boolean },
  ) => Promise<TranscriptResult>;
};

const COMMAND_TYPES = new Set<Msg['type']>([
  'GET_VIDEO_STATE',
  'PLAY_RIFF',
  'STOP',
  'SET_RATE',
  'SEEK_TO',
  'FETCH_TRANSCRIPT',
  'OPEN_IN_PAGE_PANEL',
  'CLOSE_IN_PAGE_PANEL',
]);

const LOOP_PHASES = new Set(['playing', 'gap', 'done']);
const LOOP_STOP_REASONS = new Set<LoopStopReason>([
  'user',
  'ended',
  'video-changed',
  'hidden',
  'ad',
  'autoplay-blocked',
]);

/** Only these content-script failures are worth a second acquisition path. */
const FALLBACK_REASONS = new Set<TranscriptFailureReason>([
  'empty-track',
  'fetch-failed',
  'no-captions',
]);

const ALL_FAILURE_REASONS = new Set<TranscriptFailureReason>([
  'no-captions',
  'no-video',
  'blocked',
  'login-required',
  'live-unsupported',
  'empty-track',
  'parse-failed',
  'fetch-failed',
  'not-translatable',
]);

/**
 * True when a message from a tab is a content-origin `LoopEvent` the sidebar
 * receives directly. Commands and unknown shapes return false, so the caller
 * must route them normally rather than dropping them.
 */
export function isContentEvent(senderHasTab: boolean, message: unknown): boolean {
  return senderHasTab && isLoopEvent(message);
}

export function isLoopEvent(value: unknown): value is LoopEvent {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return false;
  }

  switch (value.type) {
    case 'LOOP_PHASE':
      return (
        typeof value.phase === 'string' &&
        LOOP_PHASES.has(value.phase) &&
        Number.isInteger(value.repeatIndex) &&
        Number.isInteger(value.repeats)
      );
    case 'LOOP_STOPPED':
      return (
        typeof value.reason === 'string' &&
        LOOP_STOP_REASONS.has(value.reason as LoopStopReason)
      );
    case 'VIDEO_CHANGED':
      return value.videoId === null || typeof value.videoId === 'string';
    default:
      return false;
  }
}

/**
 * The mic-permission page broadcasts its result to extension pages. It has no
 * tab and no command to route, so the background explicitly ignores it
 * instead of answering `invalid-message`.
 */
export function isMicPermissionMessage(
  value: unknown,
): value is MicPermissionMessage {
  if (!isRecord(value)) {
    return false;
  }
  if (value.type === 'MIC_PERMISSION_GRANTED') {
    return true;
  }
  return (
    value.type === 'MIC_PERMISSION_DENIED' &&
    (value.reason === 'denied' ||
      value.reason === 'not-found' ||
      value.reason === 'failed')
  );
}

/** Validate and route one side-panel command. Never rejects. */
export async function routeMessage(
  message: unknown,
  ports: RouterPorts,
): Promise<RouteResponse> {
  const command = readCommand(message);
  if (!command) {
    return { ok: false, error: 'invalid-message' } satisfies RouteError;
  }

  try {
    return await routeCommand(command, ports);
  } catch {
    return { ok: false, error: 'route-failed' } satisfies RouteError;
  }
}

function readCommand(value: unknown): Msg | null {
  if (!isRecord(value)) {
    return null;
  }

  if (
    typeof value.type !== 'string' ||
    !COMMAND_TYPES.has(value.type as Msg['type'])
  ) {
    return null;
  }
  if (value.tabId !== undefined && typeof value.tabId !== 'number') {
    return null;
  }
  if (
    value.type === 'FETCH_TRANSCRIPT' &&
    (typeof value.videoId !== 'string' || value.videoId.length === 0)
  ) {
    return null;
  }
  if (
    value.type === 'FETCH_TRANSCRIPT' &&
    value.translateTo !== undefined &&
    value.translateTo !== 'vi'
  ) {
    return null;
  }
  if (
    value.type === 'FETCH_TRANSCRIPT' &&
    value.preferNativeVi !== undefined &&
    typeof value.preferNativeVi !== 'boolean'
  ) {
    return null;
  }
  if (
    value.type === 'SEEK_TO' &&
    (typeof value.timeMs !== 'number' ||
      !Number.isFinite(value.timeMs) ||
      value.timeMs < 0)
  ) {
    return null;
  }
  if (
    value.type === 'SEEK_TO' &&
    value.play !== undefined &&
    typeof value.play !== 'boolean'
  ) {
    return null;
  }

  return value as Msg;
}

async function routeCommand(
  message: Msg,
  ports: RouterPorts,
): Promise<RouteResponse> {
  // The in-page host exists only on `/watch`, so these commands get a stricter
  // resolution than the player commands (which also work on Shorts/embeds).
  if (
    message.type === 'OPEN_IN_PAGE_PANEL' ||
    message.type === 'CLOSE_IN_PAGE_PANEL'
  ) {
    const tab = await resolveWatchTab(message.tabId, ports);
    if (!tab.ok) {
      return tab;
    }
    return routeCommandAck(tab.tabId, message, ports);
  }

  const tab = await resolveYouTubeTab(message.tabId, ports);
  if (!tab.ok) {
    return tab;
  }

  switch (message.type) {
    case 'GET_VIDEO_STATE':
      return routeGetVideoState(tab.tabId, message, ports);
    case 'FETCH_TRANSCRIPT':
      return routeFetchTranscript(tab.tabId, message, ports);
    default:
      return routeCommandAck(tab.tabId, message, ports);
  }
}

type ResolvedTab = { ok: true; tabId: number } | RouteError;

/**
 * Resolve exactly one tab. An explicit `tabId` is used as given (a tab object
 * with a different id would mean it navigated); the active tab contributes its
 * own id. A dead id and a failed query both mean "no tab", never a blind send.
 */
async function lookupTab(
  tabId: number | undefined,
  ports: RouterPorts,
): Promise<{ tab: RouterTab; tabId: number } | null> {
  if (typeof tabId === 'number') {
    try {
      const tab = await ports.getTab(tabId);
      return tab ? { tab, tabId } : null;
    } catch {
      return null;
    }
  }

  try {
    const tab = await ports.queryActiveTab();
    if (tab && typeof tab.id === 'number') {
      return { tab, tabId: tab.id };
    }
  } catch {
    // Treat a failed query the same as no usable tab.
  }
  return null;
}

async function resolveYouTubeTab(
  tabId: number | undefined,
  ports: RouterPorts,
): Promise<ResolvedTab> {
  const found = await lookupTab(tabId, ports);
  if (found && isYouTubeTabUrl(found.tab.url)) {
    return { ok: true, tabId: found.tabId };
  }
  return { ok: false, error: 'no-youtube-tab' };
}

async function resolveWatchTab(
  tabId: number | undefined,
  ports: RouterPorts,
): Promise<ResolvedTab> {
  const found = await lookupTab(tabId, ports);
  if (!found || !isYouTubeTabUrl(found.tab.url)) {
    return { ok: false, error: 'no-youtube-tab' };
  }
  if (!isYouTubeWatchUrl(found.tab.url ?? '')) {
    return { ok: false, error: 'not-watch-page' };
  }
  return { ok: true, tabId: found.tabId };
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

async function routeCommandAck(
  tabId: number,
  message: Msg,
  ports: RouterPorts,
): Promise<RouteResponse> {
  try {
    const response = await ports.sendToTab(tabId, message);
    if (!isCommandResponse(response)) {
      return { ok: false, error: 'content-unavailable' } satisfies RouteError;
    }
    return response;
  } catch {
    return { ok: false, error: 'content-unavailable' } satisfies RouteError;
  }
}

async function routeGetVideoState(
  tabId: number,
  message: Msg,
  ports: RouterPorts,
): Promise<RouteResponse> {
  try {
    const state = await ports.sendToTab(tabId, message);
    if (!isContentVideoState(state)) {
      return { ok: false, error: 'content-unavailable' } satisfies RouteError;
    }
    return { ...state, tabId };
  } catch {
    return { ok: false, error: 'content-unavailable' } satisfies RouteError;
  }
}

function isCommandResponse(value: unknown): value is CommandResponse {
  if (!isRecord(value)) {
    return false;
  }

  if (value.ok === true) {
    return true;
  }

  return value.ok === false && typeof value.error === 'string';
}

function isContentVideoState(value: unknown): value is ContentVideoState {
  if (!isRecord(value)) {
    return false;
  }

  return (
    (value.videoId === null || typeof value.videoId === 'string') &&
    typeof value.currentTime === 'number' &&
    typeof value.duration === 'number' &&
    typeof value.paused === 'boolean' &&
    typeof value.hasVideo === 'boolean' &&
    typeof value.isLive === 'boolean' &&
    typeof value.isAd === 'boolean' &&
    typeof value.tabVisible === 'boolean'
  );
}

async function routeFetchTranscript(
  tabId: number,
  message: Extract<Msg, { type: 'FETCH_TRANSCRIPT' }>,
  ports: RouterPorts,
): Promise<RouteResponse> {
  let contentResult: TranscriptResult | null;
  try {
    contentResult = readTranscriptResult(await ports.sendToTab(tabId, message));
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

  // Never ask a second source for captions of a video the tab is not showing:
  // a stale panel or a navigated tab could store captions it can never drive.
  const gate = await probeFallbackGate(tabId, message.videoId, ports);
  if (gate === 'no-video') {
    return { ok: false, reason: 'no-video' };
  }
  if (gate !== 'match') {
    return contentResult;
  }

  return ports.fetchFallback(message.videoId, {
    translateTo: message.translateTo,
    preferNativeVi: message.preferNativeVi,
  });
}

type FallbackGate = 'match' | 'no-video' | 'unknown';

async function probeFallbackGate(
  tabId: number,
  videoId: string,
  ports: RouterPorts,
): Promise<FallbackGate> {
  try {
    const state = readContentVideoState(
      await ports.sendToTab(tabId, { type: 'GET_VIDEO_STATE' }),
    );
    if (!state) {
      return 'unknown';
    }
    if (!state.hasVideo) {
      return 'no-video';
    }
    return state.videoId === videoId ? 'match' : 'unknown';
  } catch {
    return 'unknown';
  }
}

function readContentVideoState(value: unknown): ContentVideoState | null {
  return isContentVideoState(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function readTranscriptResult(value: unknown): TranscriptResult | null {
  if (!isRecord(value)) {
    return null;
  }

  if (
    value.ok === true &&
    typeof value.videoId === 'string' &&
    typeof value.title === 'string' &&
    typeof value.channel === 'string' &&
    typeof value.durationMs === 'number' &&
    typeof value.thumbnailUrl === 'string' &&
    (value.track === 'manual' || value.track === 'asr') &&
    typeof value.lang === 'string' &&
    (value.format === 'srv3' || value.format === 'json3') &&
    Array.isArray(value.segments) &&
    typeof value.parserVersion === 'number'
  ) {
    return value as TranscriptResult;
  }

  if (
    value.ok === false &&
    typeof value.reason === 'string' &&
    ALL_FAILURE_REASONS.has(value.reason as TranscriptFailureReason)
  ) {
    return value as TranscriptResult;
  }

  return null;
}
