/**
 * ANDROID InnerTube fallback for transcript acquisition (design spec §6.1,
 * §12.1). The background router uses it when the runtime content-script path
 * answers `empty-track` / `no-captions` / `fetch-failed`, and only after the
 * tab proves it is showing the requested video. When the content script is
 * unavailable the router returns `content-unavailable`; it never falls back.
 *
 * Pure TypeScript: no `chrome.*`. `fetch`, the clock, and the abort timeout are
 * injectable so Vitest can exercise every branch without a browser. Credentials
 * are included because the extension already has host permission for
 * youtube.com; cookies also cover age-restricted videos when the user is signed
 * in.
 */

import type { TranscriptFailureReason, TranscriptResult } from './messages';
import {
  ANDROID_CLIENT_NAME,
  ANDROID_CLIENT_VERSION,
  ANDROID_PLAYER_URL,
  ANDROID_SDK_VERSION,
  PARSER_VERSION,
  buildCaptionFetchUrl,
  classifyAvailability,
  isCaptionContentType,
  isTrackTranslatable,
  normalizeRuntimeCaptionTracks,
  parseTranscriptBody,
  selectEnglishTrack,
  selectVietnameseTrack,
  type CaptionTrack,
  type PlayabilityStatus,
  type TrackSelection,
} from './youtube';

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
  /** Ask YouTube for translated captions; English stays the default. */
  translateTo?: 'vi';
  /** Prefer an existing Vietnamese caption track before `tlang=vi`. */
  preferNativeVi?: boolean;
};

type ResolvedDeps = {
  fetch: FetchLike;
  now: () => number;
  timeoutMs: number;
  translateTo?: 'vi';
  preferNativeVi: boolean;
};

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

  // Live must be proven by the player flags. `UNPLAYABLE` alone is not live:
  // classifyAvailability maps it to `blocked`, so a private/removed video is
  // never reported as a live stream.
  const availability = classifyAvailability({
    isLive: details.isLive || isLiveNow(payload.microformat),
    trackCount: tracks.length,
    playabilityStatus,
  });
  if (availability) {
    return { ok: false, reason: availability };
  }

  const english = selectEnglishTrack(tracks);
  if (!english) {
    return { ok: false, reason: 'no-captions' };
  }
  const nativeVi =
    deps.translateTo === 'vi' && deps.preferNativeVi
      ? selectVietnameseTrack(tracks)
      : null;
  if (
    !nativeVi &&
    deps.translateTo &&
    !isTrackTranslatable(english.track)
  ) {
    return { ok: false, reason: 'not-translatable' };
  }

  const candidates: AndroidTranscriptCandidate[] = [];
  if (nativeVi) {
    candidates.push({ selection: nativeVi });
  }
  if (!deps.translateTo || isTrackTranslatable(english.track)) {
    candidates.push({
      selection: english,
      translateTo: deps.translateTo,
    });
  }

  let lastFailure: TranscriptResult = { ok: false, reason: 'fetch-failed' };
  for (const candidate of candidates) {
    const result = await fetchCaptionResult(videoId, details, candidate, deps);
    if (result.ok) {
      return result;
    }
    lastFailure = result;
  }
  return lastFailure;
}

type AndroidTranscriptCandidate = {
  selection: TrackSelection;
  translateTo?: 'vi';
};

async function fetchCaptionResult(
  videoId: string,
  details: VideoDetails,
  candidate: AndroidTranscriptCandidate,
  deps: ResolvedDeps,
): Promise<TranscriptResult> {
  // `buildCaptionFetchUrl` forces fmt=srv3 and adds c=WEB. The Android baseUrl
  // already contains fmt=srv3, so URLSearchParams.set replaces it instead of
  // appending a second (ignored) parameter.
  const captionUrl = buildCaptionFetchUrl(
    candidate.selection.track.baseUrl,
    'srv3',
    candidate.translateTo,
  );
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
    track: candidate.selection.kind,
    lang: candidate.translateTo ?? candidate.selection.track.languageCode,
    translated: candidate.translateTo === 'vi',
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
    translateTo: overrides.translateTo,
    preferNativeVi: overrides.preferNativeVi ?? false,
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
    isLive: raw.isLiveContent === true,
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
