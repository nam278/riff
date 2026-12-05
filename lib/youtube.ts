/**
 * YouTube caption parsing: URL/video id, track selection, srv3/json3 cue
 * parsing, and sentence-ish segment merging. Pure TypeScript; no chrome.*.
 *
 * Design spec §6 and §12.1: prefer srv3, fall back to json3 with rolling-cue
 * dedupe, `end = next cue start`, and never trust json3 `dDurationMs` as an
 * end time.
 */

import type { Segment, TranscriptFailureReason } from './messages';

export type {
  Segment,
  TranscriptFailureReason,
  TranscriptFormat,
  TranscriptResult,
  TranscriptTrackKind,
} from './messages';

export const PARSER_VERSION = 2;

/**
 * Android InnerTube client constants from the 2026-12-01 caption spike.
 * 19.x returns HTTP 400; 20.03.25 / 20.10.38 returned playable responses.
 * Keep the version in one constant so the next client-version change is a
 * single edit plus the cutoff test (design spec §6.1, §12.1).
 */
export const ANDROID_CLIENT_NAME = 'ANDROID';
export const ANDROID_CLIENT_VERSION = '20.10.38';
export const ANDROID_SDK_VERSION = 34;
export const ANDROID_PLAYER_URL =
  'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';

const YOUTUBE_ORIGIN = 'https://www.youtube.com';
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

export type CaptionFormat = 'srv3' | 'json3';

export type ParsedYouTubeUrl = {
  videoId: string;
  /** Start offset from `t`/`start` params, in milliseconds. */
  startMs: number | null;
};

const WATCH_HOSTS = new Set(['www.youtube.com', 'youtube.com']);

/**
 * The in-page panel is watch-only: Shorts, `/embed`, `/live`, the home feed and
 * every other YouTube page stay out. A relative pathname is accepted because
 * the content script can pass `location.href` and the popup a tab URL into the
 * same check.
 */
export function isYouTubeWatchUrl(url: string): boolean {
  if (url.length === 0) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(url, 'https://www.youtube.com');
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }
  if (!WATCH_HOSTS.has(parsed.hostname.toLowerCase())) {
    return false;
  }
  return parsed.pathname === '/watch';
}

export type CaptionTrack = {
  baseUrl: string;
  languageCode: string;
  kind?: string;
  vssId?: string;
  name?: {
    simpleText?: string;
    runs?: Array<{ text?: string }>;
  };
  isTranslatable?: boolean;
};

export type TrackSelection = {
  track: CaptionTrack;
  kind: 'manual' | 'asr';
};

export type PlayabilityStatus = {
  status?: string;
  reason?: string;
};

export type AvailabilityInput = {
  isLive?: boolean;
  trackCount?: number;
  playabilityStatus?: PlayabilityStatus | null;
};

/**
 * Parse the six supported YouTube URL shapes and their `t` offset.
 * Supported: /watch?v=, youtu.be/, /shorts/, /embed/, /live/, and `t=1m30s`.
 */
export function parseYouTubeUrl(input: string): ParsedYouTubeUrl | null {
  if (!input || typeof input !== 'string') {
    return null;
  }

  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const isShortHost = host === 'youtu.be';
  const isYouTubeHost =
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com';

  if (!isShortHost && !isYouTubeHost) {
    return null;
  }

  let videoId: string | null = null;

  if (isShortHost) {
    const [first] = url.pathname.split('/').filter(Boolean);
    videoId = first ?? null;
  } else if (url.pathname === '/watch') {
    videoId = url.searchParams.get('v');
  } else {
    const match = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
    videoId = match?.[1] ?? null;
  }

  if (!videoId || !VIDEO_ID_PATTERN.test(videoId)) {
    return null;
  }

  return {
    videoId,
    startMs: parseTimeParam(url.searchParams.get('t') ?? url.searchParams.get('start')),
  };
}

function parseTimeParam(raw: string | null): number | null {
  if (!raw) {
    return null;
  }

  const value = raw.trim();
  if (/^\d+$/.test(value)) {
    return Number(value) * 1000;
  }

  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!match || (!match[1] && !match[2] && !match[3])) {
    return null;
  }

  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return (hours * 3600 + minutes * 60 + seconds) * 1000;
}

/**
 * Pick the best caption track in a language: human-made first, then ASR.
 * `vssId` starting with `a.` is ASR even when `kind` is missing.
 */
function selectLanguageTrack(
  tracks: readonly CaptionTrack[] | null | undefined,
  languagePrefix: 'en' | 'vi',
): TrackSelection | null {
  if (!tracks?.length) {
    return null;
  }

  const matches = tracks.filter(
    (track) =>
      typeof track.baseUrl === 'string' &&
      track.baseUrl.length > 0 &&
      typeof track.languageCode === 'string' &&
      track.languageCode.toLowerCase().startsWith(languagePrefix),
  );

  const manual = matches.find((track) => !isAsrTrack(track));
  if (manual) {
    return { track: manual, kind: 'manual' };
  }

  // No manual track means every remaining match is ASR; keep player order
  // rather than searching for an ASR marker that must already be there.
  const asr = matches[0];
  return asr ? { track: asr, kind: 'asr' } : null;
}

/**
 * Pick the best English caption track: human-made first, then ASR.
 * `vssId` starting with `a.` is ASR even when `kind` is missing.
 */
export function selectEnglishTrack(
  tracks: readonly CaptionTrack[] | null | undefined,
): TrackSelection | null {
  return selectLanguageTrack(tracks, 'en');
}

/** Pick an existing Vietnamese caption track when the learner prefers it. */
export function selectVietnameseTrack(
  tracks: readonly CaptionTrack[] | null | undefined,
): TrackSelection | null {
  return selectLanguageTrack(tracks, 'vi');
}

function isAsrTrack(track: CaptionTrack): boolean {
  return track.kind === 'asr' || (track.vssId ?? '').startsWith('a.');
}

export function getTrackName(track: CaptionTrack): string {
  return track.name?.simpleText ?? track.name?.runs?.[0]?.text ?? '';
}

/** YouTube only translates tracks that explicitly allow it. */
export function isTrackTranslatable(track: CaptionTrack): boolean {
  return track.isTranslatable === true;
}

/**
 * Runtime tracks do not always repeat `isTranslatable`. Fill a missing flag
 * from the matching page-response track (same vssId, else same language) so a
 * translated fetch is not rejected just because the runtime shape was sparse.
 */
export function mergeTranslationFlags(
  runtimeTracks: readonly CaptionTrack[],
  pageTracks: readonly CaptionTrack[],
): CaptionTrack[] {
  return runtimeTracks.map((track) => {
    if (track.isTranslatable !== undefined) {
      return track;
    }
    const byVssId =
      track.vssId !== undefined
        ? pageTracks.find((candidate) => candidate.vssId === track.vssId)
        : undefined;
    const match =
      byVssId ??
      pageTracks.find(
        (candidate) => candidate.languageCode === track.languageCode,
      );
    return match?.isTranslatable !== undefined
      ? { ...track, isTranslatable: match.isTranslatable }
      : track;
  });
}

/**
 * Build a fetchable caption URL. `baseUrl` may be absolute, root-relative, or
 * slashless-relative (resolved against youtube.com), and may be HTML-escaped or
 * already carry `fmt`; `URLSearchParams.set` replaces it rather than appending a
 * second `fmt` (which YouTube ignores, returning srv3 XML).
 */
export function buildCaptionUrl(baseUrl: string, format: CaptionFormat = 'srv3'): string | null {
  if (!baseUrl || typeof baseUrl !== 'string') {
    return null;
  }

  const decoded = decodeHtmlEntities(baseUrl).replace(/\\u0026/gi, '&').trim();
  if (!decoded) {
    return null;
  }

  const looksAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(decoded);
  if (!looksAbsolute) {
    // Allow slashless relative paths (`api/timedtext?...`), but reject broken
    // refs such as `://bad`, which `new URL` would silently turn into a path.
    const firstSegment = decoded.split(/[/?#]/, 1)[0] ?? '';
    if (firstSegment.includes(':')) {
      return null;
    }
  }

  let url: URL;
  try {
    url = new URL(decoded, YOUTUBE_ORIGIN);
  } catch {
    return null;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return null;
  }

  url.searchParams.set('fmt', format);
  return url.toString();
}

/**
 * Runtime caption URL for a same-origin fetch. The spike (2026-12-01) showed
 * that runtime player URLs carry `pot`/`potc`, and YouTube returns HTTP 200
 * with a zero-byte body unless `c=WEB` is present. `fmt` is forced with
 * `URLSearchParams.set`, never appended.
 */
export function buildCaptionFetchUrl(
  baseUrl: string,
  format: CaptionFormat = 'srv3',
  translateTo?: string | null,
): string | null {
  const built = buildCaptionUrl(baseUrl, format);
  if (!built) {
    return null;
  }

  const url = new URL(built);
  url.searchParams.set('c', 'WEB');
  if (translateTo) {
    // Replace an existing tlang rather than appending a second one.
    url.searchParams.set('tlang', translateTo);
  }
  return url.toString();
}

/**
 * A runtime track is only fetchable once it carries a real PoToken. The spike
 * saw URLs without `pot`, with an empty `pot`, and with `pot=0`; all returned
 * unusable bodies, so the Android fallback (#6) owns those cases.
 */
export function hasCaptionPot(baseUrl: string): boolean {
  const built = buildCaptionUrl(baseUrl, 'srv3');
  if (!built) {
    return false;
  }

  const pot = new URL(built).searchParams.get('pot');
  return pot !== null && pot !== '' && pot !== '0';
}

/**
 * Normalize `#movie_player.getAudioTrack().captionTracks` into the pure
 * `CaptionTrack` shape. Runtime tracks expose the fetch URL as `url` (not
 * `baseUrl`) per the 2026-12-01 spike; the page-response shape uses `baseUrl`.
 * Entries without a URL or language are dropped rather than throwing.
 */
export function normalizeRuntimeCaptionTracks(
  tracks: readonly unknown[] | null | undefined,
): CaptionTrack[] {
  if (!Array.isArray(tracks)) {
    return [];
  }

  const normalized: CaptionTrack[] = [];
  for (const entry of tracks) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }

    const raw = entry as Record<string, unknown>;
    const baseUrl = readTrackUrl(raw);
    const languageCode =
      typeof raw.languageCode === 'string' ? raw.languageCode.trim() : '';
    if (!baseUrl || !languageCode) {
      continue;
    }

    const track: CaptionTrack = { baseUrl, languageCode };
    if (typeof raw.kind === 'string' && raw.kind) {
      track.kind = raw.kind;
    }
    if (typeof raw.vssId === 'string' && raw.vssId) {
      track.vssId = raw.vssId;
    }
    const name = normalizeTrackName(raw.name);
    if (name) {
      track.name = name;
    }
    if (typeof raw.isTranslatable === 'boolean') {
      track.isTranslatable = raw.isTranslatable;
    }
    normalized.push(track);
  }

  return normalized;
}

function readTrackUrl(raw: Record<string, unknown>): string {
  for (const field of ['url', 'baseUrl'] as const) {
    const value = raw[field];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}

function normalizeTrackName(value: unknown): CaptionTrack['name'] | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }

  const raw = value as { simpleText?: unknown; runs?: unknown };
  const name: NonNullable<CaptionTrack['name']> = {};

  if (typeof raw.simpleText === 'string' && raw.simpleText) {
    name.simpleText = raw.simpleText;
  }

  if (Array.isArray(raw.runs)) {
    const runs = raw.runs.flatMap((run) =>
      run &&
      typeof run === 'object' &&
      typeof (run as { text?: unknown }).text === 'string'
        ? [{ text: (run as { text: string }).text }]
        : [],
    );
    if (runs.length > 0) {
      name.runs = runs;
    }
  }

  return name.simpleText !== undefined || name.runs !== undefined
    ? name
    : undefined;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();

    if (lower.startsWith('#x')) {
      return decodeCodePoint(Number.parseInt(lower.slice(2), 16), match);
    }

    if (lower.startsWith('#')) {
      return decodeCodePoint(Number.parseInt(lower.slice(1), 10), match);
    }

    return NAMED_ENTITIES[lower] ?? match;
  });
}

function decodeCodePoint(codePoint: number, fallback: string): string {
  if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
    return fallback;
  }

  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return fallback;
  }
}

/**
 * Map player-response failure states onto the transcript error taxonomy.
 * Returns null when the response looks usable.
 */
export function classifyAvailability(input: AvailabilityInput): TranscriptFailureReason | null {
  const status = input.playabilityStatus?.status?.toUpperCase();

  if (input.isLive || status === 'LIVE_STREAM_OFFLINE') {
    return 'live-unsupported';
  }

  if (status === 'LOGIN_REQUIRED') {
    return 'login-required';
  }

  if (status === 'UNPLAYABLE' || status === 'ERROR') {
    return 'blocked';
  }

  if (input.trackCount === 0) {
    return 'no-captions';
  }

  return null;
}

/**
 * Caption responses are srv3 XML or json3 JSON. A 200 with an HTML error or
 * consent page must be a failed fetch, never parsed as captions. The media
 * type is case-insensitive and parameters (`; charset=…`) are ignored.
 */
export function isCaptionContentType(
  value: string | null | undefined,
): boolean {
  if (typeof value !== 'string') {
    return false;
  }

  const mediaType = value.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (!mediaType) {
    return false;
  }

  return (
    mediaType === 'text/xml' ||
    mediaType === 'application/xml' ||
    mediaType.endsWith('+xml') ||
    mediaType === 'text/json' ||
    mediaType === 'application/json' ||
    mediaType.endsWith('+json')
  );
}

/**
 * A parsed caption cue before sentence merging.
 */
export type CaptionCue = {
  startMs: number;
  endMs: number;
  text: string;
};

export type ParsedTranscript =
  | {
      ok: true;
      format: CaptionFormat;
      cues: CaptionCue[];
      segments: Segment[];
    }
  | {
      ok: false;
      reason: 'empty-track' | 'parse-failed';
    };

export function parseSrv3(body: string): CaptionCue[] {
  if (!body) {
    return [];
  }

  const rawCues: RawCue[] = [];
  const paragraphPattern = /<p\b([^>]*)>([\s\S]*?)<\/p\s*>/gi;
  let match: RegExpExecArray | null;

  while ((match = paragraphPattern.exec(body)) !== null) {
    const attributes = match[1] ?? '';
    const inner = match[2] ?? '';
    const startMs = readTimestamp(getAttribute(attributes, 't'));
    if (startMs === null) {
      continue;
    }

    const text = normalizeText(decodeHtmlEntities(readSrv3Text(inner)));
    if (!text) {
      continue; // includes empty <p a="1"> timing markers
    }

    rawCues.push({
      startMs,
      durationMs: readDuration(getAttribute(attributes, 'd')),
      text,
    });
  }

  rawCues.sort((a, b) => a.startMs - b.startMs);
  return assignCueEnds(rawCues, 'cue-duration');
}

type Json3Segment = { utf8?: string };
type Json3Event = {
  tStartMs?: number;
  dDurationMs?: number;
  aAppend?: number | boolean;
  segs?: Json3Segment[];
};

/** Near-start gap used as the display window when json3 omits `dDurationMs`. */
const JSON3_ASSUMED_WINDOW_MS = 1000;

/**
 * Parse a json3 caption body into cues.
 *
 * Best-effort and never throws: malformed JSON or a body without an `events`
 * array yields `[]`. `dDurationMs` is display time, so it is only used to tell
 * whether two rolling windows were on screen together — never as a cue end.
 * Dedupe happens only when those windows actually overlap; an identical phrase
 * after a gap is real speech and is kept.
 */
export function parseJson3(body: string): CaptionCue[] {
  if (!body) {
    return [];
  }

  let parsed: { events?: unknown } | null;
  try {
    parsed = JSON.parse(body) as { events?: unknown } | null;
  } catch {
    return [];
  }

  if (!parsed || !Array.isArray(parsed.events)) {
    return [];
  }

  const rawCues: RawCue[] = [];
  let windowTokens: string[] = [];
  let windowEndMs = 0;

  for (const item of parsed.events) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const event = item as Json3Event;
    if (event.aAppend) {
      continue; // line-break / append markers carry no new words
    }

    if (!Array.isArray(event.segs)) {
      continue;
    }

    const joined = event.segs
      .map((segment) => (typeof segment?.utf8 === 'string' ? segment.utf8 : ''))
      .join('');
    const text = normalizeText(decodeHtmlEntities(joined.replace(/<[^>]*>/g, '')));
    if (!text) {
      continue;
    }

    const startMs = readTimestamp(event.tStartMs) ?? 0;
    const durationMs = readDuration(event.dDurationMs);
    // Without a display duration, assume only a short near-start window; a
    // missing duration must never imply that a later repeat overlaps.
    const eventEndMs = startMs + (durationMs > 0 ? durationMs : JSON3_ASSUMED_WINDOW_MS);
    const windowsOverlap = windowTokens.length > 0 && startMs < windowEndMs;
    const tokens = text.split(' ');

    if (windowsOverlap && containsTokenRun(windowTokens, tokens)) {
      // A shrunk or repeated window adds no new words. Keep the wider token run
      // for the next comparison, but extend its display end so a later redisplay
      // still counts as overlapping.
      windowEndMs = Math.max(windowEndMs, eventEndMs);
      continue;
    }

    let emittedTokens = tokens;
    if (windowsOverlap) {
      // Rolling windows can advance (shared suffix→prefix) or keep their head
      // while the tail is corrected (shared prefix); take the larger overlap so
      // neither a shrink nor a same-start correction re-emits known words.
      const overlap = Math.max(
        tokenOverlapLength(windowTokens, tokens),
        tokenLeadingOverlapLength(windowTokens, tokens),
      );
      if (overlap > 0) {
        emittedTokens = tokens.slice(overlap);
      }
    }

    const emittedText = emittedTokens.join(' ');
    const previous = rawCues[rawCues.length - 1];
    if (previous && startMs <= previous.startMs) {
      // Two windows can share a timestamp; keep one cue and append new words.
      if (!previous.text.toLowerCase().endsWith(emittedText.toLowerCase())) {
        previous.text = normalizeText(`${previous.text} ${emittedText}`);
      }
      previous.durationMs = durationMs;
    } else {
      rawCues.push({ startMs, durationMs, text: emittedText });
    }

    windowTokens = tokens;
    windowEndMs = eventEndMs;
  }

  return assignCueEnds(rawCues, 'fixed-fallback');
}

const GAP_SPLIT_MS = 700;
const BUFFER_HARD_CHARS = 90;
const BUFFER_SOFT_CHARS = 60;
const TARGET_MAX_MS = 8000;
const SEGMENT_MIN_MS = 2500;
const SEGMENT_MAX_MS = 12_000;
const SHORT_SEGMENT_MS = 1500;
const COMMA_SOFT_DURATION_MS = 8000;
const LONG_SPLIT_PAUSE_MS = 250;

const SENTENCE_END_PATTERN = /[.?!…]+["'”’)\]]*\s*$/;
const COMMA_END_PATTERN = /[,]["'”’)\]]*\s*$/;

type DraftSegment = {
  startMs: number;
  endMs: number;
  text: string;
};

/**
 * Merge caption cues into riff-sized segments.
 *
 * Cut on gaps > 700ms, > 90 chars, sentence punctuation, or when adding a cue
 * would pass the 12s cap. Commas are only soft boundaries past 60 chars or 8s.
 *
 * Two documented edge exceptions: a single cue longer than 12s is kept whole
 * (splitting would cut mid-word), and a cue bounded by a real gap can yield a
 * segment below the 2.5s minimum (padding would overlap the next segment).
 */
export function mergeCuesIntoSegments(cues: readonly CaptionCue[]): Segment[] {
  const sorted = [...cues]
    .filter((cue) => cue.text.trim().length > 0)
    .sort((a, b) => a.startMs - b.startMs);

  const drafts: DraftSegment[] = [];
  let current: DraftSegment | null = null;

  for (const cue of sorted) {
    const text = normalizeText(cue.text);
    if (!text) {
      continue;
    }

    const cueStart = Math.max(0, Math.round(cue.startMs));
    const cueEnd = Math.max(cueStart, Math.round(cue.endMs));

    if (!current) {
      current = { startMs: cueStart, endMs: cueEnd, text };
      if (shouldCloseSegment(current)) {
        drafts.push(current);
        current = null;
      }
      continue;
    }

    const gap = cueStart - current.endMs;
    const currentDuration = current.endMs - current.startMs;
    const combinedText = joinText(current.text, text);
    const combinedDuration = Math.max(current.endMs, cueEnd) - current.startMs;

    const mustSplitBefore =
      gap > GAP_SPLIT_MS ||
      combinedText.length > BUFFER_HARD_CHARS ||
      combinedDuration > SEGMENT_MAX_MS ||
      (currentDuration >= TARGET_MAX_MS && gap > LONG_SPLIT_PAUSE_MS);

    if (mustSplitBefore) {
      drafts.push(current);
      current = { startMs: cueStart, endMs: cueEnd, text };
      // The split-created segment can itself end a sentence (e.g. a gap split
      // before a punctuated cue); close it now instead of merging the next cue
      // into it.
      if (shouldCloseSegment(current)) {
        drafts.push(current);
        current = null;
      }
      continue;
    }

    current.endMs = Math.max(current.endMs, cueEnd);
    current.text = combinedText;

    if (shouldCloseSegment(current)) {
      drafts.push(current);
      current = null;
    }
  }

  if (current) {
    drafts.push(current);
  }

  const merged = mergeShortFragments(drafts);
  return merged.map((segment) => ({
    id: `seg_${segment.startMs}`,
    startMs: segment.startMs,
    endMs: segment.endMs,
    text: normalizeText(segment.text),
  }));
}

function mergeShortFragments(segments: readonly DraftSegment[]): DraftSegment[] {
  const result: DraftSegment[] = [];

  for (const segment of segments) {
    const previous = result[result.length - 1];
    const isShort = segment.endMs - segment.startMs < SHORT_SEGMENT_MS;
    const canMerge =
      previous &&
      segment.startMs - previous.endMs <= GAP_SPLIT_MS &&
      segment.endMs - previous.startMs <= SEGMENT_MAX_MS;

    if (isShort && canMerge) {
      previous.endMs = Math.max(previous.endMs, segment.endMs);
      previous.text = joinText(previous.text, segment.text);
      continue;
    }

    result.push({ ...segment });
  }

  // A short first segment has no previous; fold it into the next one.
  const first = result[0];
  const second = result[1];
  if (
    first &&
    second &&
    first.endMs - first.startMs < SHORT_SEGMENT_MS &&
    second.startMs - first.endMs <= GAP_SPLIT_MS &&
    second.endMs - first.startMs <= SEGMENT_MAX_MS
  ) {
    second.startMs = first.startMs;
    second.text = joinText(first.text, second.text);
    result.shift();
  }

  return result;
}

function shouldCloseSegment(segment: DraftSegment): boolean {
  const duration = segment.endMs - segment.startMs;
  if (duration < SEGMENT_MIN_MS) {
    return false;
  }

  if (SENTENCE_END_PATTERN.test(segment.text)) {
    return true;
  }

  return (
    COMMA_END_PATTERN.test(segment.text) &&
    (segment.text.length > BUFFER_SOFT_CHARS || duration > COMMA_SOFT_DURATION_MS)
  );
}

function joinText(left: string, right: string): string {
  if (!left) {
    return right;
  }
  if (!right) {
    return left;
  }
  return `${left} ${right}`;
}

export function parseTranscriptBody(body: string, format?: CaptionFormat): ParsedTranscript {
  if (typeof body !== 'string' || body.trim().length === 0) {
    return { ok: false, reason: 'empty-track' };
  }

  const detected = format ?? detectCaptionFormat(body);

  let cues: CaptionCue[];
  try {
    if (detected === 'json3') {
      const parsed = JSON.parse(body) as { events?: unknown } | null;
      if (!parsed || !Array.isArray(parsed.events)) {
        return { ok: false, reason: 'parse-failed' };
      }
      cues = parseJson3(body);
    } else {
      if (!/<(?:p|timedtext|body)\b/i.test(body)) {
        return { ok: false, reason: 'parse-failed' };
      }
      cues = parseSrv3(body);
    }
  } catch {
    return { ok: false, reason: 'parse-failed' };
  }

  if (cues.length === 0) {
    return { ok: false, reason: 'empty-track' };
  }

  return {
    ok: true,
    format: detected,
    cues,
    segments: mergeCuesIntoSegments(cues),
  };
}

type RawCue = {
  startMs: number;
  durationMs: number;
  text: string;
};

function detectCaptionFormat(body: string): CaptionFormat {
  return body.trimStart().startsWith('{') ? 'json3' : 'srv3';
}

const FINAL_CUE_FALLBACK_MS = 1000;

/**
 * Every non-final cue ends at the next cue's start. For the final cue, srv3 may
 * use `t+d` (the ticket allows it there); json3 must not, because
 * `dDurationMs` is display time — it gets a fixed fallback instead.
 */
function assignCueEnds(
  rawCues: readonly RawCue[],
  finalCueEnd: 'cue-duration' | 'fixed-fallback',
): CaptionCue[] {
  return rawCues.map((cue, index) => {
    const next = rawCues[index + 1];
    const fallbackEnd =
      finalCueEnd === 'cue-duration' && cue.durationMs > 0
        ? cue.startMs + cue.durationMs
        : cue.startMs + FINAL_CUE_FALLBACK_MS;
    const endMs = next && next.startMs > cue.startMs ? next.startMs : fallbackEnd;

    return {
      startMs: cue.startMs,
      endMs,
      text: cue.text,
    };
  });
}

function readSrv3Text(inner: string): string {
  return inner
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(?:s|c|span)>/gi, ' ')
    .replace(/<[^>]*>/g, '');
}

function getAttribute(attributes: string, name: string): string | null {
  const pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = attributes.match(pattern);
  if (!match) {
    return null;
  }
  return match[1] ?? match[2] ?? '';
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function readTimestamp(value: string | number | undefined | null): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }
  return Math.max(0, Math.round(numeric));
}

function readDuration(value: string | number | undefined | null): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return 0;
  }
  return Math.round(numeric);
}

/** True when `needle` appears as a contiguous run inside `haystack`. */
function containsTokenRun(haystack: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0) {
    return true;
  }

  const lastStart = haystack.length - needle.length;
  if (lastStart < 0) {
    return false;
  }

  for (let start = 0; start <= lastStart; start += 1) {
    let matches = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[start + offset] !== needle[offset]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      return true;
    }
  }

  return false;
}

/** Longest prefix shared by `previous` and `current`. */
function tokenLeadingOverlapLength(previous: readonly string[], current: readonly string[]): number {
  const max = Math.min(previous.length, current.length);
  let length = 0;
  while (length < max && previous[length] === current[length]) {
    length += 1;
  }
  return length;
}

/** Longest suffix of `previous` that equals a prefix of `current`. */
function tokenOverlapLength(previous: readonly string[], current: readonly string[]): number {
  const max = Math.min(previous.length, current.length);
  for (let length = max; length > 0; length -= 1) {
    let matches = true;
    for (let index = 0; index < length; index += 1) {
      if (previous[previous.length - length + index] !== current[index]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      return length;
    }
  }
  return 0;
}
