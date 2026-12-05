/**
 * Runtime type guards for background replies (design spec §5).
 *
 * The background router returns `RouteResponse`, a union of four shapes. The
 * side panel must never trust a `sendMessage` reply blindly: a stale extension
 * or a route error can produce an unexpected payload. These guards are pure
 * (no Chrome, no React) and covered by `tests/app/sidepanel/guards.test.ts`.
 */

import type {
  CommandResponse,
  RouteError,
  RouteErrorCode,
  RouteResponse,
  Segment,
  TranscriptFailureReason,
  TranscriptResult,
  VideoState,
} from '../../lib/messages';
import { isTransientTranscriptFailure } from '../../lib/transcript-retry';

const ROUTE_ERROR_CODES = new Set<RouteErrorCode>([
  'no-youtube-tab',
  'not-watch-page',
  'content-unavailable',
  'invalid-message',
  'route-failed',
]);

const FAILURE_REASONS = new Set<TranscriptFailureReason>([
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

const TRACK_KINDS = new Set(['manual', 'asr']);
const FORMATS = new Set(['srv3', 'json3']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isSegment(value: unknown): value is Segment {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.startMs === 'number' &&
    Number.isFinite(value.startMs) &&
    typeof value.endMs === 'number' &&
    Number.isFinite(value.endMs) &&
    value.endMs > value.startMs &&
    typeof value.text === 'string'
  );
}

export function isVideoState(value: unknown): value is VideoState {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.tabId === 'number' &&
    Number.isInteger(value.tabId) &&
    (value.videoId === null || typeof value.videoId === 'string') &&
    typeof value.currentTime === 'number' &&
    Number.isFinite(value.currentTime) &&
    typeof value.duration === 'number' &&
    typeof value.paused === 'boolean' &&
    typeof value.hasVideo === 'boolean' &&
    typeof value.isLive === 'boolean' &&
    typeof value.isAd === 'boolean' &&
    typeof value.tabVisible === 'boolean'
  );
}

export function isTranscriptResult(value: unknown): value is TranscriptResult {
  if (!isRecord(value)) {
    return false;
  }

  if (value.ok === true) {
    return (
      typeof value.videoId === 'string' &&
      value.videoId.length > 0 &&
      typeof value.title === 'string' &&
      typeof value.channel === 'string' &&
      typeof value.durationMs === 'number' &&
      Number.isFinite(value.durationMs) &&
      typeof value.thumbnailUrl === 'string' &&
      typeof value.track === 'string' &&
      TRACK_KINDS.has(value.track) &&
      typeof value.lang === 'string' &&
      (value.translated === undefined ||
        typeof value.translated === 'boolean') &&
      typeof value.format === 'string' &&
      FORMATS.has(value.format) &&
      Array.isArray(value.segments) &&
      value.segments.every(isSegment) &&
      typeof value.parserVersion === 'number' &&
      Number.isInteger(value.parserVersion)
    );
  }

  return (
    value.ok === false &&
    typeof value.reason === 'string' &&
    FAILURE_REASONS.has(value.reason as TranscriptFailureReason)
  );
}

export function isRouteError(value: unknown): value is RouteError {
  if (!isRecord(value) || value.ok !== false || typeof value.error !== 'string') {
    return false;
  }
  return ROUTE_ERROR_CODES.has(value.error as RouteErrorCode);
}

export function isCommandResponse(value: unknown): value is CommandResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return true;
  }
  return value.ok === false && typeof value.error === 'string';
}

export function isRouteResponse(value: unknown): value is RouteResponse {
  return (
    isVideoState(value) ||
    isTranscriptResult(value) ||
    isRouteError(value) ||
    isCommandResponse(value)
  );
}

export type TranscriptResponseOutcome =
  | { kind: 'success'; result: Extract<TranscriptResult, { ok: true }> }
  | { kind: 'failure'; reason: TranscriptFailureReason }
  | { kind: 'route-error'; error: RouteErrorCode }
  | { kind: 'invalid' }
  | { kind: 'unreachable' };

/** Classify a `FETCH_TRANSCRIPT` reply before the hook applies effects. */
export function classifyTranscriptResponse(
  response: unknown,
): TranscriptResponseOutcome {
  if (response === null || response === undefined) {
    return { kind: 'unreachable' };
  }
  if (isRouteError(response)) {
    return { kind: 'route-error', error: response.error };
  }
  if (!isTranscriptResult(response)) {
    return { kind: 'invalid' };
  }
  if (!response.ok) {
    return { kind: 'failure', reason: response.reason };
  }
  return { kind: 'success', result: response };
}

/** Up to three retries after the first attempt; ~800ms apart. */
export const TRANSCRIPT_RETRY_LIMIT = 3;
export const TRANSCRIPT_RETRY_DELAY_MS = 800;
/** A transient transcript answer gets one more attempt, not a long loop. */
export const TRANSCRIPT_FAILURE_RETRY_LIMIT = 1;

/**
 * A panel opened right after navigation can reach the background before the
 * content script is ready, and an ad can reject the fetch. Retry those
 * transient outcomes only for a foreground load — a background cache refresh
 * must stay silent and never hammer the tab.
 *
 * While an ad owns the player the load is deferred instead of retried: the
 * polling loop reloads it once the ad clears, so spending attempts now would
 * just build on a doomed request. The same reasoning covers a panic retry of
 * `empty-track`/`parse-failed`/`fetch-failed` after the player has settled.
 */
export function shouldRetryTranscript(
  outcome: TranscriptResponseOutcome,
  options: { background: boolean; retries: number; adShowing?: boolean },
): boolean {
  if (options.background || options.adShowing) {
    return false;
  }
  if (outcome.kind === 'failure') {
    return (
      isTransientTranscriptFailure(outcome.reason) &&
      options.retries < TRANSCRIPT_FAILURE_RETRY_LIMIT
    );
  }
  if (options.retries >= TRANSCRIPT_RETRY_LIMIT) {
    return false;
  }
  return (
    outcome.kind === 'unreachable' ||
    (outcome.kind === 'route-error' && outcome.error === 'content-unavailable')
  );
}
