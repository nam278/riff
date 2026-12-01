/**
 * ANDROID InnerTube fallback for transcript acquisition (design spec §6.1,
 * §12.1). The background router uses it when the runtime content-script path
 * returns `empty-track` / `no-captions` / `fetch-failed` (or the content script
 * never answers).
 *
 * Pure TypeScript: no `chrome.*`. `fetch`, the clock, and the abort timeout are
 * injectable so Vitest can exercise every branch without a browser. Credentials
 * are included because the extension already has host permission for
 * youtube.com; cookies also cover age-restricted videos when the user is signed
 * in.
 */

import type { TranscriptFailureReason, TranscriptResult } from './messages';
import {
  PARSER_VERSION,
  buildCaptionFetchUrl,
  classifyAvailability,
  isCaptionContentType,
  normalizeRuntimeCaptionTracks,
  parseTranscriptBody,
  selectEnglishTrack,
  type CaptionTrack,
  type PlayabilityStatus,
} from './youtube';

/**
 * Android client constants from the 2026-12-01 caption spike. 19.x returns
 * HTTP 400; 20.03.25 / 20.10.38 returned playable responses. Keep this as one
 * constant so the next client-version change is a single edit plus a test.
 */
export const ANDROID_CLIENT_NAME = 'ANDROID';
export const ANDROID_CLIENT_VERSION = '20.10.38';
export const ANDROID_SDK_VERSION = 34;
export const ANDROID_PLAYER_URL =
  'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';
export const TRANSCRIPT_FETCH_TIMEOUT_MS = 10_000;

type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export type BackgroundTranscriptDeps = {
  fetch?: FetchLike;
  /** Injectable clock; used to compute the abort deadline. */
  now?: () => number;
  /** Per-request abort timeout; defaults to 10s. */
  timeoutMs?: number;
};

type ResolvedDeps = Required<BackgroundTranscriptDeps>;

type FetchText =
  | { ok: true; response: Response; body: string }
  | { ok: false; reason: TranscriptFailureReason };

export async function fetchAndroidTranscript(
  videoId: string,
  overrides: BackgroundTranscriptDeps = {},
): Promise<TranscriptResult> {
  if (!videoId || typeof videoId !== 'string') {
    return { ok: false, reason: 'fetch-failed' };
  }

  const deps = resolveDeps(overrides);

  const player = await requestText(
    ANDROID_PLAYER_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createAndroidPlayerBody(videoId)),
    },
    deps,
  );
  if (!player.ok) {
    return { ok: false, reason: player.reason };
  }

  const payload = parseJsonObject(player.body);
  if (!payload) {
    return { ok: false, reason: 'fetch-failed' };
  }

  const details = readVideoDetails(payload.videoDetails, videoId);
  const playabilityStatus = readPlayabilityStatus(payload.playabilityStatus);
  const tracks = readCaptionTracks(payload.captions);
  const status = playabilityStatus?.status?.toUpperCase();

  // The spike saw live videos surface as UNPLAYABLE with no usable track.
  // Treat the live flag and that status as live-unsupported; ERROR stays
  // blocked, and a healthy player with no caption tracks is no-captions.
  const availability = classifyAvailability({
    isLive:
      details.isLive ||
      isLiveNow(payload.microformat) ||
      status === 'UNPLAYABLE',
    trackCount: tracks.length,
    playabilityStatus,
  });
  if (availability) {
    return { ok: false, reason: availability };
  }

  const selection = selectEnglishTrack(tracks);
  if (!selection) {
    return { ok: false, reason: 'no-captions' };
  }

  // `buildCaptionFetchUrl` forces fmt=srv3 and adds c=WEB. The Android baseUrl
  // already contains fmt=srv3, so URLSearchParams.set replaces it instead of
  // appending a second (ignored) parameter.
  const captionUrl = buildCaptionFetchUrl(selection.track.baseUrl, 'srv3');
  if (!captionUrl) {
    return { ok: false, reason: 'fetch-failed' };
  }

  const caption = await requestText(captionUrl, {}, deps);
  if (!caption.ok) {
    return { ok: false, reason: caption.reason };
  }

  // HTTP 200 with an empty body is a normal YouTube failure (missing/expired
  // PoToken, consent page); it is never a successful transcript.
  if (!caption.body.trim()) {
    return { ok: false, reason: 'empty-track' };
  }

  if (!isCaptionContentType(caption.response.headers.get('content-type'))) {
    return { ok: false, reason: 'fetch-failed' };
  }

  const parsed = parseTranscriptBody(caption.body);
  if (!parsed.ok) {
    return { ok: false, reason: parsed.reason };
  }
  if (parsed.segments.length === 0) {
    return { ok: false, reason: 'empty-track' };
  }

  return {
    ok: true,
    videoId,
    title: details.title,
    channel: details.channel,
    durationMs: details.durationMs,
    thumbnailUrl: details.thumbnailUrl,
    track: selection.kind,
    lang: selection.track.languageCode,
    format: parsed.format,
    segments: parsed.segments,
    parserVersion: PARSER_VERSION,
  };
}

function resolveDeps(overrides: BackgroundTranscriptDeps): ResolvedDeps {
  return {
    fetch:
      overrides.fetch ??
      ((input, init) => globalThis.fetch(input, init)),
    now: overrides.now ?? (() => Date.now()),
    timeoutMs: overrides.timeoutMs ?? TRANSCRIPT_FETCH_TIMEOUT_MS,
  };
}

function createAndroidPlayerBody(videoId: string): Record<string, unknown> {
  return {
    context: {
      client: {
        clientName: ANDROID_CLIENT_NAME,
        clientVersion: ANDROID_CLIENT_VERSION,
        androidSdkVersion: ANDROID_SDK_VERSION,
        hl: 'en',
        gl: 'US',
      },
    },
    videoId,
  };
}

/**
 * One request, one AbortController. The timer covers headers and body so a
 * stalled response can never leave the background router pending forever.
 */
async function requestText(
  url: string,
  init: RequestInit,
  deps: ResolvedDeps,
): Promise<FetchText> {
  const controller = new AbortController();
  const deadline = deps.now() + Math.max(0, deps.timeoutMs);
  const timeoutId = setTimeout(
    () => controller.abort(),
    Math.max(0, deadline - deps.now()),
  );

  try {
    const response = await deps.fetch(url, {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ok: false, reason: 'fetch-failed' };
    }

    const body = await response.text();
    return { ok: true, response, body };
  } catch {
    return { ok: false, reason: 'fetch-failed' };
  } finally {
    clearTimeout(timeoutId);
  }
}

function parseJsonObject(body: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(body);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

type VideoDetails = {
  title: string;
  channel: string;
  durationMs: number;
  thumbnailUrl: string;
  isLive: boolean;
};

function readVideoDetails(value: unknown, videoId: string): VideoDetails {
  const raw = readObject(value);
  const lengthSeconds = Number(raw.lengthSeconds);

  return {
    title: readString(raw.title),
    channel: readString(raw.author),
    durationMs:
      Number.isFinite(lengthSeconds) && lengthSeconds > 0
        ? Math.round(lengthSeconds * 1000)
        : 0,
    thumbnailUrl: readThumbnailUrl(raw.thumbnail, videoId),
    isLive: raw.isLiveContent === true || raw.isLive === true,
  };
}

function readThumbnailUrl(value: unknown, videoId: string): string {
  const thumbnails = readObject(value).thumbnails;

  if (Array.isArray(thumbnails)) {
    // Player thumbnails are ordered smallest → largest; take the last usable.
    for (let index = thumbnails.length - 1; index >= 0; index -= 1) {
      const url = readString(readObject(thumbnails[index]).url);
      if (url) {
        return url;
      }
    }
  }

  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function readPlayabilityStatus(value: unknown): PlayabilityStatus | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const status = readString(raw.status);
  const reason = readString(raw.reason);

  if (!status && !reason) {
    return null;
  }

  return {
    ...(status ? { status } : {}),
    ...(reason ? { reason } : {}),
  };
}

function readCaptionTracks(value: unknown): CaptionTrack[] {
  const renderer = readObject(
    readObject(value).playerCaptionsTracklistRenderer,
  );
  const tracks = renderer.captionTracks;

  return normalizeRuntimeCaptionTracks(Array.isArray(tracks) ? tracks : null);
}

function isLiveNow(value: unknown): boolean {
  const renderer = readObject(readObject(value).playerMicroformatRenderer);
  return readObject(renderer.liveBroadcastDetails).isLiveNow === true;
}

function readObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
