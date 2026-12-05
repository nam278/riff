/**
 * Transcript acquisition for the isolated content script (design spec §6).
 * Split from `content.ts` so the player-relay/loop controller stays readable;
 * behavior is unchanged apart from the caption response guards below.
 *
 * The MAIN relay supplies runtime `#movie_player.getAudioTrack()` tracks with a
 * short-lived PoToken. We only fetch once `pot` exists; a 200 with an empty
 * body stays `empty-track` (the signal for the #6 Android fallback), while a
 * non-XML/JSON body or a 10s hang is `fetch-failed`.
 */

import type { TranscriptResult } from '../../lib/messages';
import type { PlayerData } from '../../lib/player-relay';
import {
  PARSER_VERSION,
  buildCaptionFetchUrl,
  classifyAvailability,
  hasCaptionPot,
  isCaptionContentType,
  isTrackTranslatable,
  parseTranscriptBody,
  selectEnglishTrack,
  selectVietnameseTrack,
  type ParsedTranscript,
  type TrackSelection,
} from '../../lib/youtube';
import { isLiveDuration } from '../../lib/youtube-dom';

const TRACK_POLL_MS = 250;
const PLAYING_TRACK_WAIT_MS = 5000;
const PAUSED_TRACK_WAIT_MS = 1000;
const CAPTION_FETCH_TIMEOUT_MS = 10_000;

export type TranscriptDeps = {
  findVideo: () => HTMLVideoElement | null;
  requestPlayerData: () => Promise<PlayerData | null>;
  readCurrentVideoId: () => string | null;
  getDocumentTitle: () => string;
};

export type FetchTranscriptOptions = {
  translateTo?: 'vi';
  /** Prefer an existing Vietnamese caption track before `tlang=vi`. */
  preferNativeVi?: boolean;
};

type TranscriptCandidate = {
  selection: TrackSelection;
  translateTo?: 'vi';
};

export async function fetchTranscript(
  videoId: string,
  deps: TranscriptDeps,
  options: FetchTranscriptOptions = {},
): Promise<TranscriptResult> {
  const { translateTo, preferNativeVi = false } = options;
  const video = deps.findVideo();
  if (!video) {
    // A missing player is a DOM/navigation race, not a caption answer. Say
    // so, so the panel and the page subtitle strip can retry or fall back.
    return { ok: false, reason: 'fetch-failed' };
  }
  if (isLiveDuration(video.duration)) {
    return { ok: false, reason: 'live-unsupported' };
  }

  const deadline =
    Date.now() + (video.paused ? PAUSED_TRACK_WAIT_MS : PLAYING_TRACK_WAIT_MS);

  while (true) {
    const data = await deps.requestPlayerData();
    const mismatched = Boolean(
      data?.videoId && videoId && data.videoId !== videoId,
    );

    const availability = classifyAvailability({
      isLive: false,
      trackCount: data?.tracks.length ?? 0,
      playabilityStatus: mismatched ? null : data?.playabilityStatus,
    });
    if (availability && availability !== 'no-captions') {
      return { ok: false, reason: availability };
    }

    const english = mismatched
      ? null
      : selectEnglishTrack(data?.tracks ?? null);
    const nativeVi =
      english && translateTo === 'vi' && preferNativeVi
        ? selectVietnameseTrack(data?.tracks ?? null)
        : null;

    if (data && english) {
      // A track that cannot be translated is a definitive answer, not a
      // transient fetch failure: do not wait for a pot or ask Android. A
      // native VI track still works even when the English track is not
      // translatable.
      if (!nativeVi && translateTo && !isTrackTranslatable(english.track)) {
        return { ok: false, reason: 'not-translatable' };
      }

      const candidates = transcriptCandidates(
        english,
        nativeVi,
        translateTo,
      );
      const ready = candidates.find((candidate) =>
        hasCaptionPot(candidate.selection.track.baseUrl),
      );
      if (ready) {
        const first = await fetchTrackTranscript(
          data,
          ready.selection,
          video,
          deps,
          ready.translateTo,
        );
        if (first.ok) {
          return first;
        }
        const fallback = candidates.find(
          (candidate) =>
            candidate !== ready &&
            hasCaptionPot(candidate.selection.track.baseUrl),
        );
        return fallback
          ? fetchTrackTranscript(
              data,
              fallback.selection,
              video,
              deps,
              fallback.translateTo,
            )
          : first;
      }
      if (Date.now() >= deadline) {
        return { ok: false, reason: 'empty-track' };
      }
    } else if (Date.now() >= deadline) {
      // `no-captions` is final and stops retries/fallback, so only claim it
      // when the player data actually belongs to the requested video. Missing
      // or mismatched data means the SPA transition is still settling.
      return {
        ok: false,
        reason:
          data === null || mismatched ? 'fetch-failed' : 'no-captions',
      };
    }

    await delay(TRACK_POLL_MS);
  }
}

function transcriptCandidates(
  english: TrackSelection,
  nativeVi: TrackSelection | null,
  translateTo: 'vi' | undefined,
): TranscriptCandidate[] {
  const candidates: TranscriptCandidate[] = [];
  if (nativeVi) {
    candidates.push({ selection: nativeVi });
  }
  // A native VI track does not need the English track to be translatable;
  // only the `tlang=vi` fallback does.
  if (!translateTo || isTrackTranslatable(english.track)) {
    candidates.push({ selection: english, translateTo });
  }
  return candidates;
}

async function fetchTrackTranscript(
  data: PlayerData,
  selection: TrackSelection,
  video: HTMLVideoElement,
  deps: TranscriptDeps,
  translateTo?: 'vi',
): Promise<TranscriptResult> {
  const url = buildCaptionFetchUrl(
    selection.track.baseUrl,
    'srv3',
    translateTo,
  );
  if (!url) {
    return { ok: false, reason: 'fetch-failed' };
  }

  // One timer covers headers and body: a stalled response can never leave
  // FETCH_TRANSCRIPT pending indefinitely.
  const controller = new AbortController();
  const timeoutId = window.setTimeout(
    () => controller.abort(),
    CAPTION_FETCH_TIMEOUT_MS,
  );

  try {
    let response: Response;
    try {
      response = await fetch(url, {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch {
      return { ok: false, reason: 'fetch-failed' };
    }

    if (!response.ok) {
      return { ok: false, reason: 'fetch-failed' };
    }

    let body: string;
    try {
      body = await response.text();
    } catch {
      return { ok: false, reason: 'fetch-failed' };
    }

    // HTTP 200 with an empty body is the common PoToken failure, never success.
    if (!body.trim()) {
      return { ok: false, reason: 'empty-track' };
    }

    // An HTML consent/error page also arrives with 200; never parse it.
    if (!isCaptionContentType(response.headers.get('content-type'))) {
      return { ok: false, reason: 'fetch-failed' };
    }

    const parsed = parseTranscriptBody(body);
    if (!parsed.ok) {
      return { ok: false, reason: parsed.reason };
    }
    if (parsed.segments.length === 0) {
      return { ok: false, reason: 'empty-track' };
    }

    const resolvedVideoId = data.videoId ?? deps.readCurrentVideoId() ?? '';
    const durationMs =
      data.metadata.durationMs ||
      (Number.isFinite(video.duration)
        ? Math.round(video.duration * 1000)
        : 0);

    return createTranscriptResult({
      videoId: resolvedVideoId,
      title: data.metadata.title || stripYouTubeTitle(deps.getDocumentTitle()),
      channel: data.metadata.channel,
      durationMs,
      thumbnailUrl:
        data.metadata.thumbnailUrl ||
        (resolvedVideoId
          ? `https://i.ytimg.com/vi/${resolvedVideoId}/hqdefault.jpg`
          : ''),
      selection,
      parsed,
      lang: translateTo,
      translated: translateTo === 'vi',
    });
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/** Pure mapping from the selected track + parsed body to the wire contract. */
export function createTranscriptResult(input: {
  videoId: string;
  title: string;
  channel: string;
  durationMs: number;
  thumbnailUrl: string;
  selection: TrackSelection;
  parsed: Extract<ParsedTranscript, { ok: true }>;
  /** Override for translated captions; defaults to the English track language. */
  lang?: string;
  /** True when the cues are YouTube's `tlang` auto-translation. */
  translated?: boolean;
}): TranscriptResult {
  return {
    ok: true,
    videoId: input.videoId,
    title: input.title,
    channel: input.channel,
    durationMs: input.durationMs,
    thumbnailUrl: input.thumbnailUrl,
    track: input.selection.kind,
    lang: input.lang ?? input.selection.track.languageCode,
    translated: input.translated ?? false,
    format: input.parsed.format,
    segments: input.parsed.segments,
    parserVersion: PARSER_VERSION,
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function stripYouTubeTitle(title: string): string {
  return title.replace(/\s*-\s*YouTube\s*$/i, '').trim();
}
