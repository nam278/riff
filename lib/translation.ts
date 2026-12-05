/**
 * Translation sources and Chrome Translator API adapter (design spec v1.2,
 * tickets #16–#17).
 *
 * Pure TypeScript: the browser global is injected as a small port so Vitest
 * can exercise the client without Chrome. The client owns the cached
 * translator instance, model download progress, and retry after a failed
 * create/translate. No text leaves the device.
 */

import type { AiFailureKind } from './ai';
import type { Segment, TranscriptFailureReason } from './messages';

export const TRANSLATION_SOURCE_LANG = 'en';
export const TRANSLATION_TARGET_LANG = 'vi';

export const TRANSLATION_SOURCES = [
  'auto',
  'on-device',
  'youtube',
  'ai',
] as const;

export type TranslationSource = (typeof TRANSLATION_SOURCES)[number];
export const DEFAULT_TRANSLATION_SOURCE: TranslationSource = 'auto';
export const YOUTUBE_TRANSLATION_LANG = 'vi' as const;

export function isTranslationSource(
  value: unknown,
): value is TranslationSource {
  return (
    typeof value === 'string' &&
    (TRANSLATION_SOURCES as readonly string[]).includes(value)
  );
}

/** Session cache key for YouTube captions (video + target lang + source preference). */
export function youtubeTranslationCacheKey(
  videoId: string,
  preferNativeVi = false,
): string {
  return preferNativeVi
    ? `${videoId}:${YOUTUBE_TRANSLATION_LANG}:native`
    : `${videoId}:${YOUTUBE_TRANSLATION_LANG}`;
}

/** Empty/failed caption responses are worth one automatic retry. */
export function shouldRetryYouTubeTranslation(
  reason: TranscriptFailureReason,
): boolean {
  return reason === 'empty-track' || reason === 'fetch-failed';
}

export type ResolvedTranslationSource = 'on-device' | 'youtube' | 'ai';

export function translationSourceLabel(source: TranslationSource): string {
  switch (source) {
    case 'auto':
      return 'Tự động';
    case 'on-device':
      return 'On-device';
    case 'youtube':
      return 'YouTube';
    case 'ai':
      return 'AI';
  }
}

/**
 * The first source a preference asks for. `auto` starts with YouTube: the
 * native VI track when `preferVietnameseCaptions` is on, otherwise
 * `tlang=vi`. With `preferAiOverOnDevice`, `auto` then tries AI before
 * `tlang=vi` and on-device; explicit sources never fall back.
 */
export function primaryTranslationSource(
  source: TranslationSource,
): ResolvedTranslationSource {
  switch (source) {
    case 'youtube':
      return 'youtube';
    case 'on-device':
      return 'on-device';
    case 'ai':
      return 'ai';
    case 'auto':
      return 'youtube';
  }
}

/** Only `auto` may fall back to another source. */
export function allowsOnDeviceFallback(source: TranslationSource): boolean {
  return source === 'auto';
}

/**
 * The riff list keeps showing the YouTube cue map whenever it is the primary
 * source for `auto`, even when the active card fell back for a cue gap.
 * With `preferAiOverOnDevice`, an existing VI track still wins; a `tlang=vi`
 * map is only primary once AI could not run. Explicit YouTube only uses the
 * map its own request resolved.
 */
export function listUsesYoutubeCues(
  source: TranslationSource,
  resolvedSource: ResolvedTranslationSource | null,
  hasCues: boolean,
  options: {
    preferAiOverOnDevice?: boolean;
    /** `true` = `tlang=vi`, `false` = native VI track, `null` = unknown. */
    youtubeTranslated?: boolean | null;
    /** AI already failed for the active riff, so `tlang=vi` is next. */
    tlangPrimary?: boolean;
  } = {},
): boolean {
  if (!hasCues) {
    return false;
  }
  if (source === 'auto') {
    if (options.preferAiOverOnDevice === true) {
      if (options.youtubeTranslated === false) {
        return true;
      }
      return options.tlangPrimary === true;
    }
    return true;
  }
  return source === 'youtube' && resolvedSource === 'youtube';
}

/**
 * v1.21: the secondary `tlang=vi` map fetched when a native VI track had a
 * gap. It only becomes visible after AI failed, and only for `auto`.
 */
export function listUsesYouTubeFallback(
  source: TranslationSource,
  hasFallbackCues: boolean,
  options: {
    preferAiOverOnDevice?: boolean;
    /** AI already failed for the active riff or the row queue. */
    tlangActive?: boolean;
  } = {},
): boolean {
  if (!hasFallbackCues) {
    return false;
  }
  return (
    source === 'auto' &&
    options.preferAiOverOnDevice === true &&
    options.tlangActive === true
  );
}

/**
 * v1.21: merge the list's active YouTube maps with AI/on-device rows.
 * A native VI map wins outright; a `tlang=vi` map wins unless the learner
 * asked for AI and the row already has an AI result; the secondary tlang map
 * only fills the native map's gaps. Explicit non-auto sources keep their map.
 */
export function mergeListTranslations(input: {
  source: TranslationSource;
  preferAiOverOnDevice: boolean;
  rows: ReadonlyMap<string, string>;
  primary: ReadonlyMap<string, string> | null;
  /** `true` when `primary` is a native VI track, `false` for `tlang=vi`. */
  primaryIsNative: boolean;
  fallback: ReadonlyMap<string, string> | null;
}): Map<string, string> {
  const merged = new Map(input.rows);
  if (input.source !== 'auto') {
    for (const [id, text] of input.primary ?? []) {
      merged.set(id, text);
    }
    for (const [id, text] of input.fallback ?? []) {
      if (!merged.has(id)) {
        merged.set(id, text);
      }
    }
    return merged;
  }

  const primaryWins =
    input.primaryIsNative || !input.preferAiOverOnDevice;
  for (const [id, text] of input.primary ?? []) {
    if (primaryWins || !merged.has(id)) {
      merged.set(id, text);
    }
  }
  for (const [id, text] of input.fallback ?? []) {
    if (!merged.has(id)) {
      merged.set(id, text);
    }
  }
  return merged;
}

/**
 * v1.21: whether the list should fetch the secondary `tlang=vi` map for a
 * native track's visible gaps. The active card only fetches it when its own
 * riff is uncovered, so a native-covered active riff needs this lazy path to
 * keep the promised native → AI → tlang → on-device order. The fetch is
 * worthwhile once AI cannot serve those gaps and no tlang map is loaded yet.
 */
export function listNeedsTlangForNativeGaps(input: {
  source: TranslationSource;
  preferAiOverOnDevice: boolean;
  /** `true` = native VI track, `false` = `tlang=vi`, `null` = unresolved. */
  nativeTrack: boolean | null;
  fallbackLoaded: boolean;
  aiRowsDisabled: boolean;
  activeAiFellBack: boolean;
  hasUncoveredVisibleRow: boolean;
}): boolean {
  return (
    input.source === 'auto' &&
    input.preferAiOverOnDevice &&
    input.nativeTrack === true &&
    !input.fallbackLoaded &&
    input.aiRowsDisabled &&
    !input.activeAiFellBack &&
    input.hasUncoveredVisibleRow
  );
}

/**
 * Panel hint naming the YouTube provenance. Native VI captions are the
 * learner's own track; `tlang=vi` is YouTube's machine translation.
 */
export function youtubeProvenanceHint(translated: boolean): string {
  return translated
    ? 'YouTube tự dịch từ phụ đề tiếng Anh (tlang=vi).'
    : 'Đang dùng phụ đề tiếng Việt có sẵn của video.';
}

const PENDING_SOURCE: Record<
  TranslationSource,
  ResolvedTranslationSource | null
> = {
  auto: null,
  'on-device': 'on-device',
  youtube: 'youtube',
  ai: 'ai',
};

/** The source shown while a request is pending; auto resolves later. */
export function activeSourceFor(
  source: TranslationSource,
): ResolvedTranslationSource | null {
  return PENDING_SOURCE[source];
}

/** How far outside the riff a translated cue may still be a match. */
export const TRANSLATION_NEAREST_MS = 500;
function cleanCueText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Pick the translated caption text for `[startMs, endMs]`: overlap first,
 * then the nearest cue within 500ms, otherwise null. Overlapping cues are
 * joined in time order with duplicate text removed.
 */
export function translationForRange(
  segments: readonly Pick<Segment, 'startMs' | 'endMs' | 'text'>[],
  startMs: number,
  endMs: number,
  nearestMs: number = TRANSLATION_NEAREST_MS,
): string | null {
  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(endMs) ||
    endMs <= startMs
  ) {
    return null;
  }

  const overlapping = segments
    .filter((segment) => segment.endMs > startMs && segment.startMs < endMs)
    .slice()
    .sort((a, b) => a.startMs - b.startMs);

  const parts: string[] = [];
  const seen = new Set<string>();
  for (const segment of overlapping) {
    const text = cleanCueText(segment.text);
    if (text && !seen.has(text)) {
      seen.add(text);
      parts.push(text);
    }
  }
  if (parts.length > 0) {
    return parts.join(' ');
  }

  let best: { distance: number; text: string } | null = null;
  for (const segment of segments) {
    const text = cleanCueText(segment.text);
    if (!text) {
      continue;
    }
    const distance =
      segment.endMs <= startMs
        ? startMs - segment.endMs
        : segment.startMs >= endMs
          ? segment.startMs - endMs
          : 0;
    if (distance > nearestMs) {
      continue;
    }
    if (best === null || distance < best.distance) {
      best = { distance, text };
    }
  }
  return best?.text ?? null;
}

/**
 * Map every riff to the Vietnamese cue that overlaps it. YouTube returns the
 * whole `tlang=vi` track in one fetch, so the list can show all translations
 * without waiting for scroll.
 */
export function segmentTranslationsFromCues(
  segments: readonly Pick<Segment, 'id' | 'startMs' | 'endMs'>[],
  cues: readonly Pick<Segment, 'startMs' | 'endMs' | 'text'>[],
): Map<string, string> {
  const translations = new Map<string, string>();
  for (const segment of segments) {
    const text = translationForRange(cues, segment.startMs, segment.endMs);
    if (text !== null) {
      translations.set(segment.id, text);
    }
  }
  return translations;
}

/**
 * The English sentence immediately before `segmentId`, or an empty string at
 * the start of the transcript. Panel and page-subtitle AI requests share this
 * rule so a prefetched line keeps the same cache identity when it becomes
 * active.
 */
export function previousSegmentText(
  segments: readonly Pick<Segment, 'id' | 'text'>[],
  segmentId: string | null,
): string {
  if (segmentId === null) {
    return '';
  }
  const index = segments.findIndex((segment) => segment.id === segmentId);
  if (index <= 0) {
    return '';
  }
  return segments[index - 1]?.text.trim() ?? '';
}

export type AiTranslationContextTarget = {
  id: string;
  text: string;
  /** Previous English sentence, or the active sentence for the first target. */
  context: string;
};

/**
 * How many upcoming sentences v1.19 warms in one AI batch. Shared by the
 * panel planner and the page-subtitle request guard.
 */
export const AI_TRANSLATION_BATCH_MAX = 3;

/**
 * The next `count` non-empty sentences after the active one, each carrying the
 * sentence before it. This is the single prefetch planner for the page
 * subtitle and the side panel; it ignores unknown or empty active ids.
 */
export function nextAiContextTargets(
  segments: readonly Pick<Segment, 'id' | 'text'>[],
  activeId: string | null,
  count = AI_TRANSLATION_BATCH_MAX,
  skipIds: ReadonlySet<string> = new Set(),
): AiTranslationContextTarget[] {
  if (activeId === null) {
    return [];
  }
  const limit = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (limit === 0) {
    return [];
  }
  const activeIndex = segments.findIndex((segment) => segment.id === activeId);
  if (activeIndex < 0) {
    return [];
  }

  let context = segments[activeIndex]?.text.trim() ?? '';
  const targets: AiTranslationContextTarget[] = [];
  for (
    let index = activeIndex + 1;
    index < segments.length && targets.length < limit;
    index += 1
  ) {
    const segment = segments[index];
    if (segment === undefined) {
      continue;
    }
    const text = segment.text.trim();
    if (text.length === 0) {
      continue;
    }
    if (skipIds.has(segment.id)) {
      // Still advance context: the next target's previous sentence is this
      // one even when another queue already owns its translation.
      context = text;
      continue;
    }
    targets.push({ id: segment.id, text: segment.text, context });
    context = text;
  }
  return targets;
}

/**
 * Pick the visible rows that still need an on-device translation, in document
 * order. The active riff is the card's job, so it stays out of this queue.
 */
export function orderSegmentTranslationQueue(input: {
  segments: readonly Pick<Segment, 'id' | 'text'>[];
  activeId: string | null;
  visibleIds: Iterable<string>;
  translated: ReadonlySet<string>;
  enqueued: ReadonlySet<string>;
}): Array<{ id: string; text: string }> {
  const visible = new Set(input.visibleIds);
  const queue: Array<{ id: string; text: string }> = [];
  for (const segment of input.segments) {
    const text = segment.text.trim();
    if (
      text.length === 0 ||
      segment.id === input.activeId ||
      !visible.has(segment.id) ||
      input.translated.has(segment.id) ||
      input.enqueued.has(segment.id)
    ) {
      continue;
    }
    queue.push({ id: segment.id, text: segment.text });
  }
  return queue;
}

export type YouTubeTranslationFailure =
  | TranscriptFailureReason
  | 'missing'
  | 'route-failed';

/**
 * Failures worth remembering for the whole video/source/preference in `auto`
 * so a dead track is not refetched for every riff. Transient transport
 * failures stay retryable; a per-riff `missing` cue is not a track failure and
 * must never poison later riffs.
 */
export function shouldRememberYouTubeFailure(
  reason: YouTubeTranslationFailure,
): boolean {
  switch (reason) {
    case 'no-captions':
    case 'not-translatable':
    case 'login-required':
    case 'live-unsupported':
    case 'blocked':
      return true;
    case 'no-video':
    case 'empty-track':
    case 'parse-failed':
    case 'fetch-failed':
    case 'missing':
    case 'route-failed':
      return false;
  }
}

/** YouTube alignment/transport failures plus shared AI adapter failures. */
export type TranslationFailure = YouTubeTranslationFailure | AiFailureKind;

const YOUTUBE_FAILURES: Record<YouTubeTranslationFailure, true> = {
  'no-captions': true,
  'no-video': true,
  blocked: true,
  'login-required': true,
  'live-unsupported': true,
  'empty-track': true,
  'parse-failed': true,
  'fetch-failed': true,
  'not-translatable': true,
  missing: true,
  'route-failed': true,
};

export function isYouTubeTranslationFailure(
  value: TranslationFailure | null,
): value is YouTubeTranslationFailure {
  return (
    value !== null &&
    (YOUTUBE_FAILURES as Record<string, true | undefined>)[value] === true
  );
}

export type RiffTranslationStatus =
  | OnDeviceTranslationStatus
  | 'not-translatable'
  | 'missing';

/**
 * Badge label, hint and action for the card. On-device statuses keep the
 * ticket #16 copy; YouTube failures use the reason-specific hint.
 */
export type TranslationStatusInput = {
  progress?: number | null;
  failureReason?: TranslationFailure | null;
  aiHint?: string | null;
  aiLabel?: string | null;
};

export function translationStatusCopy(
  status: RiffTranslationStatus,
  activeSource: ResolvedTranslationSource | null,
  {
    progress = null,
    failureReason = null,
    aiHint = null,
    aiLabel = null,
  }: TranslationStatusInput = {},
): TranslationStatusCopy {
  if (activeSource === 'ai') {
    switch (status) {
      case 'off':
        return { label: '', hint: null, action: null };
      case 'ready':
        return { label: 'AI', hint: null, action: null };
      case 'checking':
        return {
          label: 'AI',
          hint: `Đang dịch bằng ${aiLabel ?? 'AI'}…`,
          action: null,
        };
      case 'error':
        return {
          label: 'Lỗi dịch',
          hint: aiHint ?? 'Không dịch được bằng AI. Thử lại.',
          action: 'retry',
        };
      default:
        return { label: 'AI', hint: aiHint, action: null };
    }
  }

  switch (status) {
    case 'ready':
      return {
        label: activeSource
          ? translationSourceLabel(activeSource)
          : 'Sẵn sàng',
        hint: null,
        action: null,
      };
    case 'checking':
      if (activeSource === 'youtube') {
        return {
          label: translationSourceLabel('youtube'),
          hint: 'Đang lấy bản dịch từ YouTube…',
          action: null,
        };
      }
      if (activeSource === 'on-device') {
        return {
          label: translationSourceLabel('on-device'),
          hint: 'Đang dịch trên máy…',
          action: null,
        };
      }
      return {
        label: 'Đang kiểm tra',
        hint: 'Đang kiểm tra nguồn dịch…',
        action: null,
      };
    case 'not-translatable':
      return {
        label: 'Không có bản dịch',
        hint: youtubeTranslationHint('not-translatable'),
        action: 'retry',
      };
    case 'missing':
      return {
        label: 'Chưa khớp',
        hint: youtubeTranslationHint('missing'),
        // The transcript is cached; rerunning the same range cannot help.
        action: null,
      };
    case 'error':
      if (activeSource === 'youtube') {
        return {
          label: 'Lỗi dịch',
          hint: youtubeTranslationHint(
            isYouTubeTranslationFailure(failureReason)
              ? failureReason
              : 'fetch-failed',
          ),
          action: 'retry',
        };
      }
      return onDeviceStatusCopy('error');
    default:
      return onDeviceStatusCopy(status, progress);
  }
}

/** Vietnamese hint for a failed YouTube translation fetch or alignment. */
export function youtubeTranslationHint(
  reason: YouTubeTranslationFailure,
): string {
  switch (reason) {
    case 'not-translatable':
      return 'Video này không có bản dịch tiếng Việt.';
    case 'empty-track':
      return 'YouTube không trả về bản dịch cho video này.';
    case 'fetch-failed':
      return 'Không tải được bản dịch từ YouTube.';
    case 'no-captions':
      return 'Video không có phụ đề để dịch.';
    case 'missing':
      return 'Không tìm thấy bản dịch khớp với câu này.';
    case 'route-failed':
      return 'Không kết nối được tới YouTube.';
    default:
      return 'Không lấy được bản dịch tiếng Việt từ video này.';
  }
}

export type TranslatorAvailability =
  | 'unavailable'
  | 'downloadable'
  | 'downloading'
  | 'available';

export type TranslatorLanguageOptions = {
  sourceLanguage: string;
  targetLanguage: string;
};

export type TranslatorMonitor = {
  addEventListener(
    type: 'downloadprogress',
    listener: (event: { loaded: number }) => void,
  ): void;
};

export type TranslatorCreateOptions = TranslatorLanguageOptions & {
  monitor?: (monitor: TranslatorMonitor) => void;
};

export type TranslatorLike = {
  translate(text: string): Promise<string>;
  destroy?(): void;
};

/** The subset of the global `Translator` namespace Riff uses. */
export type TranslatorPort = {
  availability(options: TranslatorLanguageOptions): Promise<TranslatorAvailability>;
  create(options: TranslatorCreateOptions): Promise<TranslatorLike>;
};

export type TranslatorClient = {
  availability(): Promise<TranslatorAvailability>;
  /** Create (or reuse) the EN→VI translator; `onProgress` is 0..1. */
  ensure(onProgress?: (loaded: number) => void): Promise<TranslatorLike>;
  translate(text: string): Promise<string>;
  reset(): void;
};

/**
 * Card-level status for the on-device source. `downloadable` is the resting
 * state when the model needs a user gesture; `downloading` only applies while
 * `ensure()` is reporting progress.
 */
export type OnDeviceTranslationStatus =
  | 'off'
  | 'checking'
  | 'unsupported'
  | 'unavailable'
  | 'downloadable'
  | 'downloading'
  | 'ready'
  | 'error';

export type TranslationStatusCopy = {
  label: string;
  hint: string | null;
  action: 'download' | 'retry' | null;
};

/** Vietnamese copy for the translation card's status row (ticket #16). */
export function onDeviceStatusCopy(
  status: OnDeviceTranslationStatus,
  progress: number | null = null,
): TranslationStatusCopy {
  switch (status) {
    case 'off':
      return { label: '', hint: null, action: null };
    case 'checking':
      return {
        label: 'Đang kiểm tra',
        hint: 'Đang kiểm tra gói dịch on-device…',
        action: null,
      };
    case 'unsupported':
      return {
        label: 'Không hỗ trợ',
        hint: 'Trình duyệt chưa hỗ trợ dịch on-device. Dùng Chrome 138+ hoặc Edge 148+ để dịch trên máy.',
        action: 'retry',
      };
    case 'unavailable':
      return {
        label: 'Không khả dụng',
        hint: 'Máy chưa có gói dịch Anh → Việt. Thử lại sau hoặc chọn nguồn khác.',
        action: 'retry',
      };
    case 'downloadable':
      return {
        label: 'Cần tải gói',
        hint: 'Cần tải gói dịch Anh → Việt để dịch ngay trên máy.',
        action: 'download',
      };
    case 'downloading': {
      if (progress === null) {
        return {
          label: 'Đang tải gói',
          hint: 'Chrome đang tải gói dịch — giữ side panel mở.',
          action: null,
        };
      }
      const percent = Math.round(
        Math.min(1, Math.max(0, progress)) * 100,
      );
      return {
        label: `Đang tải ${percent}%`,
        hint: 'Đang tải gói dịch — giữ side panel mở.',
        action: null,
      };
    }
    case 'ready':
      return { label: 'On-device', hint: null, action: null };
    case 'error':
      return {
        label: 'Lỗi dịch',
        hint: 'Không dịch được câu này. Thử lại nhé.',
        action: 'retry',
      };
  }
}

const OPTIONS: TranslatorLanguageOptions = {
  sourceLanguage: TRANSLATION_SOURCE_LANG,
  targetLanguage: TRANSLATION_TARGET_LANG,
};

/**
 * One on-device translator for the panel session. The active card and the
 * riff list share the instance, its download progress, and its cache so the
 * same sentence is never translated twice.
 */
let sharedClient: TranslatorClient | null | undefined;

export function sharedTranslatorClient(): TranslatorClient | null {
  if (sharedClient === undefined) {
    const port = readTranslatorPort(globalThis);
    sharedClient = port ? createTranslatorClient(port) : null;
  }
  return sharedClient;
}

const onDeviceTextCache = new Map<string, string>();

function normalizeCachedText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Session cache for on-device text, shared by the card and the riff list. */
export function readOnDeviceTranslation(text: string): string | undefined {
  return onDeviceTextCache.get(normalizeCachedText(text));
}

export function writeOnDeviceTranslation(
  text: string,
  translation: string,
): void {
  onDeviceTextCache.set(normalizeCachedText(text), translation);
}

/**
 * Bind `self.Translator` into the injectable port. An absent or partial
 * global is reported as null, never a throw, so the side panel can show a
 * plain "not supported" hint.
 */
export function readTranslatorPort(value: unknown): TranslatorPort | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const candidate = (value as { Translator?: unknown }).Translator;
  if (
    !candidate ||
    (typeof candidate !== 'object' && typeof candidate !== 'function')
  ) {
    return null;
  }

  const availability = (candidate as { availability?: unknown }).availability;
  const create = (candidate as { create?: unknown }).create;
  if (typeof availability !== 'function' || typeof create !== 'function') {
    return null;
  }

  return {
    availability: (options) =>
      (
        availability as (
          options: TranslatorLanguageOptions,
        ) => Promise<TranslatorAvailability>
      ).call(candidate, options),
    create: (options) =>
      (
        create as (options: TranslatorCreateOptions) => Promise<TranslatorLike>
      ).call(candidate, options),
  };
}

export function createTranslatorClient(port: TranslatorPort): TranslatorClient {
  let instance: TranslatorLike | null = null;
  let creating: Promise<TranslatorLike> | null = null;
  let generation = 0;

  const availability = async (): Promise<TranslatorAvailability> => {
    try {
      return await port.availability(OPTIONS);
    } catch {
      return 'unavailable';
    }
  };

  const ensure = async (
    onProgress?: (loaded: number) => void,
  ): Promise<TranslatorLike> => {
    if (instance) {
      return instance;
    }
    if (creating) {
      return creating;
    }

    const currentGeneration = generation;
    const options: TranslatorCreateOptions = { ...OPTIONS };
    if (onProgress) {
      options.monitor = (monitor) => {
        monitor.addEventListener('downloadprogress', (event) => {
          onProgress(event.loaded);
        });
      };
    }

    creating = port
      .create(options)
      .then((created) => {
        if (currentGeneration === generation) {
          instance = created;
        } else {
          created.destroy?.();
        }
        return created;
      })
      .finally(() => {
        if (currentGeneration === generation) {
          creating = null;
        }
      });

    return creating;
  };

  const reset = () => {
    generation += 1;
    const current = instance;
    instance = null;
    creating = null;
    try {
      current?.destroy?.();
    } catch {
      // A destroyed/closed translator is already unusable.
    }
  };

  const translate = async (text: string): Promise<string> => {
    const translator = await ensure();
    try {
      return await translator.translate(text);
    } catch (error) {
      reset();
      throw error;
    }
  };

  return { availability, ensure, translate, reset };
}
