/**
 * Local persistence over `chrome.storage.local` (design spec §9).
 *
 * Keys stay split so a progress write never rewrites the transcript:
 *   video:<videoId>    -> VideoRecord
 *   progress:<videoId> -> Progress
 *   index              -> Index
 *
 * This is the only `lib/` module allowed to touch `chrome.*`, and even here
 * the dependency is injected as a `StorageAreaLike`. Logic is exercised by
 * Vitest with an in-memory fake; `getRiffStorage()` binds the real area only
 * when `chrome.storage.local` exists.
 *
 * Persisted values are validated with zod at the boundary. Invalid data is
 * treated as missing and the broken key is dropped instead of surfacing an
 * exception into the side panel. A failed read is not missing data:
 * `getVideo`/`getProgress` throw `StorageReadError` when the storage API
 * errors, and return `null` only for absent or invalid payloads. Writes from
 * the panel are progress-only (`enqueueProgress`/`flush`); video and index
 * writes go through `putVideo`/`saveIndex` so eviction and index bookkeeping
 * always run. The caller owns the 500ms progress debounce and the
 * `pagehide`/`visibilitychange` flush. This module contains no timers.
 */

import { z } from 'zod';

import {
  DEFAULT_AI_EFFORT,
  DEFAULT_AI_MODEL_ID,
  DEFAULT_AI_PROVIDER_ID,
} from './ai';
import {
  DEFAULT_IN_PAGE_PANEL_WIDTH,
  DEFAULT_PANEL_SURFACE,
  IN_PAGE_PANEL_WIDTH_MAX,
  IN_PAGE_PANEL_WIDTH_MIN,
  PANEL_SURFACES,
  type PanelSurface,
} from './in-page-panel';
import type { Segment, TranscriptFormat, TranscriptTrackKind } from './messages';
import { PRACTICE_MODES, type PracticeMode } from './modes';
import {
  PAGE_SUBTITLE_EDGE_STYLES,
  PAGE_SUBTITLE_FONT_FAMILIES,
  PAGE_SUBTITLE_HEX_COLOR_PATTERN,
  PAGE_SUBTITLE_OPACITY_MAX,
  PAGE_SUBTITLE_OPACITY_MIN,
  PAGE_SUBTITLE_SHADOW_MAX,
  PAGE_SUBTITLE_SHADOW_MIN,
  PAGE_SUBTITLE_SIZE_MAX,
  PAGE_SUBTITLE_SIZE_MIN,
  PAGE_SUBTITLE_WEIGHT_MAX,
  PAGE_SUBTITLE_WEIGHT_MIN,
  createDefaultPageSubtitleStyle,
  type PageSubtitleStyle,
} from './page-subtitle-style';
import {
  DEFAULT_TRANSLATION_SOURCE,
  type TranslationSource,
} from './translation';

export type RiffStatus = 'new' | 'again' | 'good';

export type RiffState = {
  status: RiffStatus;
  /** Legacy v1.1 repeat count; v1.2 writes 1 (one pass per attempt). */
  repeats: number;
  attempts: number;
  goodCount: number;
  lastAt: number;
};

export type LoopMark = {
  id: string;
  startMs: number;
  endMs: number;
  label?: string;
};

export type Progress = {
  activeSegmentId: string | null;
  loopMarks: LoopMark[];
  riffState: Record<string, RiffState>;
  lastOpenedAt: number;
};

export type TranscriptRecord = {
  segments: Segment[];
  track: TranscriptTrackKind;
  format: TranscriptFormat;
  lang: string;
  fetchedAt: number;
  parserVersion: number;
};

export type VideoRecord = {
  videoId: string;
  title: string;
  channel: string;
  durationMs: number;
  thumbnailUrl: string;
  transcript: TranscriptRecord;
};

/** One cached AI translation; the cache key is the record key. */
export type AiTranslationEntry = {
  translation: string;
  /** Epoch ms when the translation was produced. */
  at: number;
};

export type AiTranslationCache = {
  version: 1;
  /** Epoch ms of the last write, used for per-video LRU eviction. */
  updatedAt: number;
  entries: Record<string, AiTranslationEntry>;
};

export type GapMode = 'short' | 'normal' | 'long';
export type UiLang = 'vi' | 'en';

export type ThemeMode = 'light' | 'dark' | 'system';
/** Visual skin, independent of light/dark. Comic is the original look. */
export type ThemeStyle =
  | 'comic'
  | 'studio'
  | 'notebook'
  | 'editorial'
  | 'cassette';

export type Settings = {
  /** Legacy v1.1 repeat default; v1.2 one-shot playback no longer reads it. */
  defaultRepeats: number;
  defaultRate: number;
  /** Legacy v1.1 gap preset; v1.2 one-shot playback no longer reads it. */
  gapMode: GapMode;
  uiLang: UiLang;
  theme: ThemeMode;
  /** v1.5 visual skin; `comic` keeps the hard-outline look. */
  themeStyle: ThemeStyle;
  /** v1.2 translation card; off by default. */
  translationEnabled: boolean;
  /** v1.2 translation source; v1.20 `auto` tries YouTube before on-device. */
  translationSource: TranslationSource;
  /** Prefer an existing Vietnamese caption track over YouTube auto-translation. */
  preferVietnameseCaptions: boolean;
  /** v1.21: `auto` tries AI after YouTube and before on-device. */
  preferAiOverOnDevice: boolean;
  /** Shared AI provider id; OpenCode Go is the first preset. */
  aiProvider: string;
  /** Selected AI model id for the provider catalog. */
  aiModel: string;
  /** Selected reasoning effort; empty when the model has none. */
  aiEffort: string;
  /** v1.27 manual provider base URL; empty until the learner saves one. */
  aiManualBaseUrl: string;
  /** v1.8 `/btw` chat from the lookup input; off by default. */
  aiBtwEnabled: boolean;
  /** v1.9 custom `/btw` system prompt; empty uses the built-in default. */
  aiBtwSystemPrompt: string;
  /** v1.3 usage mode; v1.10 adds `dictation`. */
  practiceMode: PracticeMode;
  /** v1.3 watch mode follows the playing riff; can be turned off in the panel. */
  autoScroll: boolean;
  /** v1.11 read-only subtitle strip on the YouTube watch page. */
  pageSubtitle: boolean;
  /** v1.17 in-player overlay is opt-in; absent/old indexes default below. */
  pageSubtitleInVideo: boolean;
  /** v1.17 global appearance for the strip, both surfaces. */
  pageSubtitleStyle: PageSubtitleStyle;
  /** v1.24 panel surface; old profiles stay on the Chrome side panel. */
  panelSurface: PanelSurface;
  /** v1.24 in-page panel width in px; the host clamps it to 320–560. */
  inPagePanelWidth: number;
  /** v1.4 external word/phrase lookup. */
  lookupEnabled: boolean;
  /** Lookup triggers; both can be on at once. */
  lookupSelection: boolean;
  lookupDoubleClick: boolean;
  /** Open the result card on selection; otherwise show a small Tra button. */
  lookupAutoOpen: boolean;
  /** Page-wide lookup, not just the transcript; needs all-sites content access. */
  lookupPage: boolean;
};

export type Index = {
  version: 1;
  videoIds: string[];
  settings: Settings;
};

export const INDEX_KEY = 'index';
export const INDEX_VERSION = 1;

export const DEFAULT_SETTINGS: Settings = {
  defaultRepeats: 3,
  defaultRate: 1,
  gapMode: 'normal',
  uiLang: 'vi',
  theme: 'system',
  themeStyle: 'comic',
  translationEnabled: false,
  translationSource: DEFAULT_TRANSLATION_SOURCE,
  preferVietnameseCaptions: true,
  preferAiOverOnDevice: false,
  aiProvider: DEFAULT_AI_PROVIDER_ID,
  aiModel: DEFAULT_AI_MODEL_ID,
  aiEffort: DEFAULT_AI_EFFORT,
  aiManualBaseUrl: '',
  aiBtwEnabled: false,
  aiBtwSystemPrompt: '',
  practiceMode: 'watch',
  autoScroll: true,
  pageSubtitle: true,
  pageSubtitleInVideo: false,
  pageSubtitleStyle: createDefaultPageSubtitleStyle(),
  panelSurface: DEFAULT_PANEL_SURFACE,
  inPagePanelWidth: DEFAULT_IN_PAGE_PANEL_WIDTH,
  lookupEnabled: true,
  lookupSelection: true,
  lookupDoubleClick: true,
  lookupAutoOpen: true,
  lookupPage: true,
};

export const TRANSCRIPT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Cap on the number of `video:*` records; progress, index and settings are outside it. */
export const MAX_VIDEOS = 50;
export const AI_TRANSLATION_VERSION = 1;
/** Cached translations are dropped after 30 days. */
export const AI_TRANSLATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Per-video LRU cap across `ai-translation:*` documents. */
export const MAX_AI_TRANSLATION_VIDEOS = 50;
/** Per-video entry cap; oldest entries are evicted first. */
export const MAX_AI_TRANSLATION_ENTRIES = 2000;
/**
 * Byte cap for the `video:*` records only. `chrome.storage.local` also has a
 * whole-area budget (`QUOTA_BYTES`, ~10 MB by default); when the area exposes
 * it, `putVideo` checks the total with `getBytesInUse` in addition to this
 * cap, so progress/index keys cannot push the store over the real limit.
 */
export const MAX_VIDEO_BYTES = 5 * 1024 * 1024;

const VIDEO_KEY_PREFIX = 'video:';
const PROGRESS_KEY_PREFIX = 'progress:';
const AI_KEY_PREFIX = 'ai:key:';
const AI_TRANSLATION_KEY_PREFIX = 'ai-translation:';
const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function videoKey(videoId: string): string {
  return `${VIDEO_KEY_PREFIX}${videoId}`;
}

export function progressKey(videoId: string): string {
  return `${PROGRESS_KEY_PREFIX}${videoId}`;
}

/** Per-provider API key; kept out of the index and never synced. */
export function aiKey(providerId: string): string {
  return `${AI_KEY_PREFIX}${providerId}`;
}

/** Whether a storage key belongs to the per-provider API key namespace. */
export function isAiKeyStorageKey(key: string): boolean {
  return key.startsWith(AI_KEY_PREFIX);
}

/** Per-video AI translation cache document. */
export function aiTranslationKey(videoId: string): string {
  return `${AI_TRANSLATION_KEY_PREFIX}${videoId}`;
}

/** True for any per-video AI translation cache document key. */
export function isAiTranslationKey(key: string): boolean {
  return key.startsWith(AI_TRANSLATION_KEY_PREFIX);
}

/** `Segment.id` is derived from the start time, so a re-fetch keeps it. */
export function segmentId(startMs: number): string {
  return `seg_${startMs}`;
}

/** Current rating for a riff; a missing entry is `new` (design spec §9). */
export function riffStatus(progress: Progress, segmentId: string): RiffStatus {
  return progress.riffState[segmentId]?.status ?? 'new';
}

export function createDefaultIndex(): Index {
  return {
    version: INDEX_VERSION,
    videoIds: [],
    settings: {
      ...DEFAULT_SETTINGS,
      pageSubtitleStyle: createDefaultPageSubtitleStyle(),
    },
  };
}

export class StorageValidationError extends Error {
  constructor(message = 'invalid riff storage payload') {
    super(message);
    this.name = 'StorageValidationError';
  }
}

export class StorageQuotaError extends Error {
  constructor(message = 'chrome.storage.local quota exceeded') {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

/**
 * The storage API failed, so we do not know whether the key exists. Callers
 * must not treat this like missing data (for example by initializing fresh
 * progress for a video that may still have a saved record).
 */
export class StorageReadError extends Error {
  readonly key: string;

  constructor(key: string, cause?: unknown) {
    super(`failed to read storage key: ${key}`);
    this.name = 'StorageReadError';
    this.key = key;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

const nonNegativeInt = z.number().int().nonnegative();
const epochMs = nonNegativeInt;
const videoIdSchema = z.string().regex(YOUTUBE_VIDEO_ID);
const segmentIdSchema = z.string().regex(/^seg_(0|[1-9]\d*)$/);

const segmentSchema = z
  .object({
    id: segmentIdSchema,
    startMs: nonNegativeInt,
    endMs: nonNegativeInt,
    text: z.string(),
  })
  .strict()
  .superRefine((segment, ctx) => {
    if (segment.id !== segmentId(segment.startMs)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['id'],
        message: 'segment id must be seg_<startMs>',
      });
    }
    if (segment.endMs <= segment.startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endMs'],
        message: 'endMs must be after startMs',
      });
    }
  });

const transcriptSchema = z
  .object({
    segments: z.array(segmentSchema).min(1),
    track: z.enum(['manual', 'asr']),
    format: z.enum(['srv3', 'json3']),
    lang: z.string().min(1),
    fetchedAt: epochMs,
    parserVersion: nonNegativeInt,
  })
  .strict();

const riffStateSchema = z
  .object({
    status: z.enum(['new', 'again', 'good']),
    repeats: nonNegativeInt,
    attempts: nonNegativeInt,
    goodCount: nonNegativeInt,
    lastAt: epochMs,
  })
  .strict();

const loopMarkSchema = z
  .object({
    id: z.string().min(1),
    startMs: nonNegativeInt,
    endMs: nonNegativeInt,
    label: z.string().optional(),
  })
  .strict()
  .refine((mark) => mark.endMs > mark.startMs, {
    path: ['endMs'],
    message: 'endMs must be after startMs',
  });

const progressSchema = z
  .object({
    activeSegmentId: z.string().min(1).nullable(),
    loopMarks: z.array(loopMarkSchema),
    riffState: z.record(z.string(), riffStateSchema),
    lastOpenedAt: epochMs,
  })
  .strict();

const aiTranslationEntrySchema = z
  .object({
    translation: z.string().min(1),
    at: epochMs,
  })
  .strict();

const aiTranslationCacheSchema = z
  .object({
    version: z.literal(AI_TRANSLATION_VERSION),
    updatedAt: epochMs,
    entries: z.record(z.string().min(1), aiTranslationEntrySchema),
  })
  .strict();

const pageSubtitleHexColor = z
  .string()
  .regex(PAGE_SUBTITLE_HEX_COLOR_PATTERN, 'expected a #rrggbb colour');

/** EN defaults to 500 and VI to 400, so each line needs its own schema. */
function pageSubtitleLineStyleSchema(defaultWeight: number) {
  return z
    .object({
      fontFamily: z.enum(PAGE_SUBTITLE_FONT_FAMILIES).default('youtube'),
      fontWeight: z
        .number()
        .int()
        .min(PAGE_SUBTITLE_WEIGHT_MIN)
        .max(PAGE_SUBTITLE_WEIGHT_MAX)
        .default(defaultWeight),
      italic: z.boolean().default(false),
      color: z
        .union([z.literal('auto'), pageSubtitleHexColor])
        .default('auto'),
      sizePercent: z
        .number()
        .min(PAGE_SUBTITLE_SIZE_MIN)
        .max(PAGE_SUBTITLE_SIZE_MAX)
        .default(100),
      shadow: z
        .union([
          z.literal('auto'),
          z
            .number()
            .min(PAGE_SUBTITLE_SHADOW_MIN)
            .max(PAGE_SUBTITLE_SHADOW_MAX),
        ])
        .default('auto'),
      edge: z.enum(PAGE_SUBTITLE_EDGE_STYLES).default('auto'),
    })
    .strict();
}

const pageSubtitleEnStyleSchema = pageSubtitleLineStyleSchema(500);
const pageSubtitleViStyleSchema = pageSubtitleLineStyleSchema(400);

const pageSubtitleBackgroundSchema = z
  .object({
    mode: z.enum(['auto', 'custom']).default('auto'),
    color: pageSubtitleHexColor.default('#000000'),
    opacity: z
      .number()
      .min(PAGE_SUBTITLE_OPACITY_MIN)
      .max(PAGE_SUBTITLE_OPACITY_MAX)
      .default(60),
  })
  .strict();

/**
 * v1.17 style. Every nested field defaults so older indexes and partial
 * patches get the v1.17 look (v1.23 adds the overlay Drop Shadow edge);
 * `en` and `vi` keep their own weights.
 */
const pageSubtitleStyleSchema = z
  .object({
    en: pageSubtitleEnStyleSchema.default(
      () => createDefaultPageSubtitleStyle().en,
    ),
    vi: pageSubtitleViStyleSchema.default(
      () => createDefaultPageSubtitleStyle().vi,
    ),
    background: pageSubtitleBackgroundSchema.default(
      () => createDefaultPageSubtitleStyle().background,
    ),
  })
  .strict()
  .default(() => createDefaultPageSubtitleStyle());

const settingsSchema = z
  .object({
    defaultRepeats: z.number().int().min(1),
    defaultRate: z.number().positive().finite(),
    gapMode: z.enum(['short', 'normal', 'long']),
    uiLang: z.enum(['vi', 'en']),
    // Optional so indexes written before the theme setting keep their values.
    theme: z.enum(['light', 'dark', 'system']).default('system'),
    // `minimal` (Gọn) retired in v1.25: old profiles move to Studio.
    themeStyle: z.preprocess(
      (value) => (value === 'minimal' ? 'studio' : value),
      z
        .enum(['comic', 'studio', 'notebook', 'editorial', 'cassette'])
        .default('comic'),
    ),
    // Optional so indexes written before v1.2 default translation off/auto.
    translationEnabled: z.boolean().default(false),
    translationSource: z
      .enum(['auto', 'on-device', 'youtube', 'ai'])
      .default('auto'),
    // Optional so indexes written before v1.14 prefer native VI captions.
    preferVietnameseCaptions: z.boolean().default(true),
    // Optional so indexes written before v1.21 keep AI out of auto.
    preferAiOverOnDevice: z.boolean().default(false),
    // Optional so indexes written before the AI adapter default to Go.
    aiProvider: z.string().min(1).default(DEFAULT_AI_PROVIDER_ID),
    aiModel: z.string().default(DEFAULT_AI_MODEL_ID),
    aiEffort: z.string().default(DEFAULT_AI_EFFORT),
    // Optional so pre-v1.27 indexes start with no manual endpoint.
    aiManualBaseUrl: z.string().default(''),
    // Optional so indexes written before v1.8 default `/btw` off.
    aiBtwEnabled: z.boolean().default(false),
    // Optional so indexes written before v1.9 use the built-in prompt.
    aiBtwSystemPrompt: z.string().default(''),
    // Optional so indexes written before v1.3 default to watch mode.
    practiceMode: z.enum(PRACTICE_MODES).default('watch'),
    // Optional so indexes written before watch auto-scroll existed keep it on.
    autoScroll: z.boolean().default(true),
    // Optional so indexes written before v1.11 default the page bar on.
    pageSubtitle: z.boolean().default(true),
    // Optional so pre-v1.16 indexes default below; explicit v1.16 values survive.
    pageSubtitleInVideo: z.boolean().default(false),
    // Optional so pre-v1.17 indexes get the v1.17 defaults; v1.23 edge auto.
    pageSubtitleStyle: pageSubtitleStyleSchema,
    // Optional so indexes written before v1.24 keep the Chrome side panel.
    panelSurface: z.enum(PANEL_SURFACES).default(DEFAULT_PANEL_SURFACE),
    inPagePanelWidth: z
      .number()
      .int()
      .min(IN_PAGE_PANEL_WIDTH_MIN)
      .max(IN_PAGE_PANEL_WIDTH_MAX)
      .default(DEFAULT_IN_PAGE_PANEL_WIDTH),
    // Optional so indexes written before v1.4 default lookup on with drag select.
    lookupEnabled: z.boolean().default(true),
    lookupSelection: z.boolean().default(true),
    lookupDoubleClick: z.boolean().default(true),
    lookupAutoOpen: z.boolean().default(true),
    lookupPage: z.boolean().default(true),
  })
  .strict();

const videoRecordSchema = z
  .object({
    videoId: videoIdSchema,
    title: z.string(),
    channel: z.string(),
    durationMs: nonNegativeInt,
    thumbnailUrl: z.string(),
    transcript: transcriptSchema,
  })
  .strict();

const indexSchema = z
  .object({
    version: z.literal(INDEX_VERSION),
    videoIds: z.array(videoIdSchema),
    settings: settingsSchema,
  })
  .strict()
  .refine((index) => new Set(index.videoIds).size === index.videoIds.length, {
    path: ['videoIds'],
    message: 'videoIds must be unique',
  });

/**
 * The subset of `chrome.storage.StorageArea` used by Riff. Keeping it
 * structural lets tests pass an in-memory fake with no chrome globals.
 */
export type StorageAreaLike = {
  get(keys?: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
  getBytesInUse?(keys?: string | string[] | null): Promise<number>;
  setAccessLevel?(options: { accessLevel: 'TRUSTED_CONTEXTS' }): Promise<void>;
  QUOTA_BYTES?: number;
};

export type RiffStorageOptions = {
  /** Injected clock for cache freshness checks. */
  now?: () => number;
  limits?: {
    maxVideos?: number;
    maxVideoBytes?: number;
  };
};

export type RiffStorage = {
  getIndex(): Promise<Index>;
  saveIndex(index: Index): Promise<void>;
  /** Read+merge+write inside the serialized chain; safe against `putVideo`. */
  updateSettings(patch: Partial<Settings>): Promise<void>;
  /** Read a provider API key; null when missing or empty. */
  getAiKey(providerId: string): Promise<string | null>;
  /** Save a provider API key; null/empty removes it. */
  setAiKey(providerId: string, key: string | null): Promise<void>;
  /** Read a video's AI translation cache; expired/invalid data is dropped. */
  getAiTranslations(videoId: string): Promise<AiTranslationCache | null>;
  /**
   * Merge entries into a video's cache. Expired entries are pruned, the
   * per-video entry cap evicts the oldest, and the document cap evicts the
   * least recently written video cache.
   */
  putAiTranslations(
    videoId: string,
    entries: Record<string, AiTranslationEntry>,
  ): Promise<void>;
  /** Remove every `ai-translation:*` document; API keys and videos stay. */
  clearAiTranslations(): Promise<void>;
  getVideo(videoId: string): Promise<VideoRecord | null>;
  putVideo(video: VideoRecord): Promise<void>;
  removeVideo(videoId: string): Promise<void>;
  getProgress(videoId: string): Promise<Progress | null>;
  /** Stage a progress write; `flush()` applies queued values in order. */
  enqueueProgress(videoId: string, progress: Progress): void;
  /**
   * Apply queued writes, serialized behind any in-flight write. A failed
   * `area.set` re-queues the batch for the next flush and rejects.
   */
  flush(): Promise<FlushResult>;
  /** Total bytes in use, or null when neither the API nor the estimate worked. */
  getBytesInUse(): Promise<number | null>;
  /** Transcript freshness using the injected clock. */
  isFresh(video: Pick<VideoRecord, 'transcript'>, parserVersion: number): boolean;
};

export type FlushResult = {
  /** Queued keys whose payload was invalid; they were not written. */
  dropped: string[];
};

/**
 * A transcript is reusable only when the merge/parser version matches, it was
 * fetched within the last seven days, and it actually contains segments. An
 * empty capture is never a valid cache entry. Future timestamps are treated as
 * stale rather than trusted.
 */
export function isTranscriptFresh(
  record: Pick<VideoRecord, 'transcript'>,
  now: number,
  parserVersion: number,
): boolean {
  const { fetchedAt, parserVersion: storedVersion, segments } = record.transcript;
  if (storedVersion !== parserVersion || fetchedAt > now || segments.length === 0) {
    return false;
  }
  return now - fetchedAt < TRANSCRIPT_TTL_MS;
}

/** Drop entries that are future-dated or older than the AI cache TTL. */
function freshAiEntries(
  entries: Record<string, AiTranslationEntry>,
  at: number,
): Record<string, AiTranslationEntry> {
  return Object.fromEntries(
    Object.entries(entries).filter(
      ([, entry]) => entry.at <= at && at - entry.at < AI_TRANSLATION_TTL_MS,
    ),
  );
}

const utf8 = new TextEncoder();

/**
 * Chrome's quota accounting is JSON bytes, so measure the serialized form in
 * UTF-8 rather than string length (UTF-16 code units).
 */
function byteSize(key: string, value: unknown): number {
  const json = JSON.stringify(value);
  return utf8.encode(key).length + (json === undefined ? 0 : utf8.encode(json).length);
}

function isQuotaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /QUOTA_BYTES|quota/i.test(message);
}

function salvageSettings(raw: unknown): Settings {
  if (raw !== null && typeof raw === 'object' && 'settings' in raw) {
    const parsed = settingsSchema.safeParse((raw as Record<string, unknown>).settings);
    if (parsed.success) {
      return parsed.data;
    }
  }
  return {
    ...DEFAULT_SETTINGS,
    pageSubtitleStyle: createDefaultPageSubtitleStyle(),
  };
}

export function createRiffStorage(
  area: StorageAreaLike,
  options: RiffStorageOptions = {},
): RiffStorage {
  const nowMs = options.now ?? Date.now;
  const maxVideos = options.limits?.maxVideos ?? MAX_VIDEOS;
  const maxVideoBytes = options.limits?.maxVideoBytes ?? MAX_VIDEO_BYTES;

  let configured: Promise<void> | null = null;
  let writeChain: Promise<void> = Promise.resolve();
  const queued = new Map<string, unknown>();
  /** Cache storage key -> updatedAt, loaded once per storage instance. */
  let aiCacheIndex: Map<string, number> | null = null;

  function ensureConfigured(): Promise<void> {
    if (configured === null) {
      configured = (async () => {
        if (typeof area.setAccessLevel !== 'function') {
          return;
        }
        try {
          await area.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
        } catch {
          // Older builds or a managed policy may reject the access level.
          // Storage still works; keep the failure out of the panel.
        }
      })();
    }
    return configured;
  }

  function serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = writeChain.then(task, task);
    writeChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function readValue(key: string): Promise<unknown> {
    const items = await area.get(key);
    return items[key];
  }

  async function readAll(): Promise<Record<string, unknown> | null> {
    try {
      return await area.get(null);
    } catch {
      return null;
    }
  }

  /**
   * Enumerate cache documents once, dropping corrupt siblings. Later writes
   * update this map instead of reading the whole storage area every second.
   */
  async function loadAiCacheIndex(): Promise<Map<string, number> | null> {
    if (aiCacheIndex !== null) {
      return aiCacheIndex;
    }
    const all = await readAll();
    if (all === null) {
      return null;
    }
    const index = new Map<string, number>();
    for (const [storageKey, value] of Object.entries(all)) {
      if (!storageKey.startsWith(AI_TRANSLATION_KEY_PREFIX)) {
        continue;
      }
      const parsed = aiTranslationCacheSchema.safeParse(value);
      if (!parsed.success) {
        try {
          await area.remove(storageKey);
        } catch {
          // Best effort; the write below still decides the outcome.
        }
        continue;
      }
      index.set(storageKey, parsed.data.updatedAt);
    }
    aiCacheIndex = index;
    return index;
  }

  async function readLastOpened(videoIds: string[]): Promise<Map<string, number>> {
    const opened = new Map<string, number>();
    if (videoIds.length === 0) {
      return opened;
    }

    let items: Record<string, unknown> = {};
    try {
      items = await area.get(videoIds.map(progressKey));
    } catch {
      items = {};
    }

    for (const videoId of videoIds) {
      const parsed = progressSchema.safeParse(items[progressKey(videoId)]);
      opened.set(videoId, parsed.success ? parsed.data.lastOpenedAt : 0);
    }
    return opened;
  }

  async function measureKeysBytes(keys: string[]): Promise<number> {
    if (keys.length === 0) {
      return 0;
    }

    if (typeof area.getBytesInUse === 'function') {
      try {
        return await area.getBytesInUse(keys);
      } catch {
        // Fall through to the JSON estimate.
      }
    }

    let items: Record<string, unknown> = {};
    try {
      items = await area.get(keys);
    } catch {
      items = {};
    }
    return keys.reduce((total, key) => total + byteSize(key, items[key]), 0);
  }

  async function measureTotalBytes(): Promise<number | null> {
    if (typeof area.getBytesInUse === 'function') {
      try {
        return await area.getBytesInUse(null);
      } catch {
        // Fall through to the JSON estimate.
      }
    }
    const all = await readAll();
    if (all === null) {
      return null;
    }
    return Object.entries(all).reduce(
      (total, [key, value]) => total + byteSize(key, value),
      0,
    );
  }

  function oldestFirst(videoIds: string[], opened: Map<string, number>): string[] {
    return [...videoIds].sort(
      (left, right) => (opened.get(left) ?? 0) - (opened.get(right) ?? 0),
    );
  }

  function sameIds(left: string[], right: string[]): boolean {
    return (
      left.length === right.length && left.every((videoId, index) => videoId === right[index])
    );
  }

  /** True only when a valid record is already stored under the video key. */
  async function hasStoredVideo(videoId: string): Promise<boolean> {
    try {
      const parsed = videoRecordSchema.safeParse(await readValue(videoKey(videoId)));
      return parsed.success && parsed.data.videoId === videoId;
    } catch {
      return false;
    }
  }

  /**
   * Delete `video:*` and `ai-translation:*` keys the index does not
   * reference. They cannot be opened from the panel and their bytes make a
   * quota error impossible to recover from, so reclaiming them is always
   * correct. Returns true when a retry is worth attempting.
   */
  async function sweepOrphanVideos(knownVideoIds: string[]): Promise<boolean> {
    const all = await readAll();
    if (all === null) {
      return false;
    }

    const known = new Set(knownVideoIds);
    const orphans = Object.keys(all).filter((key) => {
      if (key.startsWith(VIDEO_KEY_PREFIX)) {
        return !known.has(key.slice(VIDEO_KEY_PREFIX.length));
      }
      if (key.startsWith(AI_TRANSLATION_KEY_PREFIX)) {
        return !known.has(key.slice(AI_TRANSLATION_KEY_PREFIX.length));
      }
      return false;
    });
    if (orphans.length === 0) {
      return false;
    }

    try {
      await area.remove(orphans);
      for (const orphan of orphans) {
        aiCacheIndex?.delete(orphan);
      }
      return true;
    } catch {
      return false;
    }
  }

  async function dropVideoIfInvalid(videoId: string, key: string): Promise<void> {
    await serialize(async () => {
      let raw: unknown;
      try {
        raw = await readValue(key);
      } catch {
        return;
      }
      const parsed = videoRecordSchema.safeParse(raw);
      if (parsed.success && parsed.data.videoId === videoId) {
        return;
      }
      try {
        await area.remove(key);
      } catch {
        // Treat as missing; the next read retries the cleanup.
      }
    });
  }

  async function dropProgressIfInvalid(key: string): Promise<void> {
    await serialize(async () => {
      let raw: unknown;
      try {
        raw = await readValue(key);
      } catch {
        return;
      }
      if (progressSchema.safeParse(raw).success) {
        return;
      }
      try {
        await area.remove(key);
      } catch {
        // Treat as missing; the next read retries the cleanup.
      }
    });
  }

  async function rebuildIndex(
    raw: unknown,
  ): Promise<{ index: Index; canPersist: boolean }> {
    const rebuilt: Index = {
      version: INDEX_VERSION,
      videoIds: [],
      settings: salvageSettings(raw),
    };

    const all = await readAll();
    if (all === null) {
      return { index: rebuilt, canPersist: false };
    }

    const lastOpened = new Map<string, number>();
    const invalidVideoKeys: string[] = [];

    for (const [key, value] of Object.entries(all)) {
      if (key.startsWith(VIDEO_KEY_PREFIX)) {
        const videoId = key.slice(VIDEO_KEY_PREFIX.length);
        const parsed = videoRecordSchema.safeParse(value);
        // A record that fails the current schema, or that names a different
        // video than its key, is unusable: drop it so its bytes cannot block
        // quota eviction forever.
        if (!parsed.success || parsed.data.videoId !== videoId) {
          invalidVideoKeys.push(key);
          continue;
        }
        rebuilt.videoIds.push(videoId);
      } else if (key.startsWith(PROGRESS_KEY_PREFIX)) {
        const videoId = key.slice(PROGRESS_KEY_PREFIX.length);
        const parsed = progressSchema.safeParse(value);
        if (parsed.success) {
          lastOpened.set(videoId, parsed.data.lastOpenedAt);
        }
      }
    }

    if (invalidVideoKeys.length > 0) {
      try {
        await area.remove(invalidVideoKeys);
      } catch {
        // Best effort; the next rebuild retries the cleanup.
      }
    }

    rebuilt.videoIds.sort(
      (left, right) => (lastOpened.get(right) ?? 0) - (lastOpened.get(left) ?? 0),
    );
    return { index: rebuilt, canPersist: true };
  }

  async function loadIndex(): Promise<Index> {
    let raw: unknown;
    let readFailed = false;
    try {
      raw = await readValue(INDEX_KEY);
    } catch {
      readFailed = true;
    }

    const parsed = indexSchema.safeParse(raw);
    if (parsed.success) {
      return parsed.data;
    }

    const rebuilt = await rebuildIndex(raw);
    // Never persist a rebuild over an index we could not read, or when the
    // scan failed: a transient API error must not orphan saved videos behind
    // a fresh, valid-looking empty index.
    if (rebuilt.canPersist && !readFailed) {
      try {
        await area.set({ [INDEX_KEY]: rebuilt.index });
      } catch {
        // Keep serving the rebuilt index in memory; the next read retries.
      }
    }
    return rebuilt.index;
  }

  async function getIndex(): Promise<Index> {
    await ensureConfigured();
    return serialize(loadIndex);
  }

  async function saveIndex(index: Index): Promise<void> {
    await ensureConfigured();
    const parsed = indexSchema.safeParse(index);
    if (!parsed.success) {
      throw new StorageValidationError('invalid index');
    }
    await serialize(() => area.set({ [INDEX_KEY]: parsed.data }));
  }

  /**
   * Merge a settings patch into the index. The read and the write share one
   * serialized task, so a concurrent `putVideo` (which also rewrites the
   * index) cannot drop either update.
   */
  async function updateSettings(patch: Partial<Settings>): Promise<void> {
    await ensureConfigured();
    await serialize(async () => {
      const index = await loadIndex();
      const parsed = settingsSchema.safeParse({ ...index.settings, ...patch });
      if (!parsed.success) {
        throw new StorageValidationError('invalid settings');
      }
      await area.set({
        [INDEX_KEY]: { ...index, settings: parsed.data },
      });
    });
  }

  async function getAiKey(providerId: string): Promise<string | null> {
    await ensureConfigured();
    const key = aiKey(providerId);

    // Read, validate and clean up inside one serialized task so a concurrent
    // `setAiKey` cannot be deleted by a stale cleanup.
    return serialize(async () => {
      let raw: unknown;
      try {
        raw = await readValue(key);
      } catch (error) {
        throw new StorageReadError(key, error);
      }
      if (typeof raw !== 'string') {
        if (raw !== undefined) {
          try {
            await area.remove(key);
          } catch {
            // Best effort; the next read retries the cleanup.
          }
        }
        return null;
      }
      const value = raw.trim();
      return value.length > 0 ? value : null;
    });
  }

  async function setAiKey(
    providerId: string,
    key: string | null,
  ): Promise<void> {
    await ensureConfigured();
    await serialize(async () => {
      const storageKey = aiKey(providerId);
      const value = key?.trim() ?? '';
      if (value.length === 0) {
        await area.remove(storageKey);
        return;
      }
      await area.set({ [storageKey]: value });
    });
  }

  async function getAiTranslations(
    videoId: string,
  ): Promise<AiTranslationCache | null> {
    await ensureConfigured();
    if (!videoIdSchema.safeParse(videoId).success) {
      throw new StorageValidationError(`invalid video id: ${videoId}`);
    }
    const key = aiTranslationKey(videoId);

    return serialize(async () => {
      let raw: unknown;
      try {
        raw = await readValue(key);
      } catch (error) {
        throw new StorageReadError(key, error);
      }

      const parsed = aiTranslationCacheSchema.safeParse(raw);
      if (!parsed.success) {
        if (raw !== undefined) {
          try {
            await area.remove(key);
            aiCacheIndex?.delete(key);
          } catch {
            // Best effort; the next read retries the cleanup.
          }
        }
        return null;
      }

      const entries = freshAiEntries(parsed.data.entries, nowMs());
      if (Object.keys(entries).length === 0) {
        try {
          await area.remove(key);
          aiCacheIndex?.delete(key);
        } catch {
          // Best effort; the next read retries the cleanup.
        }
        return null;
      }
      return { ...parsed.data, entries };
    });
  }

  async function putAiTranslations(
    videoId: string,
    entries: Record<string, AiTranslationEntry>,
  ): Promise<void> {
    await ensureConfigured();
    if (!videoIdSchema.safeParse(videoId).success) {
      throw new StorageValidationError(`invalid video id: ${videoId}`);
    }

    const at = nowMs();
    const incoming = new Map<string, AiTranslationEntry>();
    for (const [cacheKey, entry] of Object.entries(entries)) {
      if (cacheKey.trim().length === 0) {
        throw new StorageValidationError('invalid AI translation cache key');
      }
      const parsed = aiTranslationEntrySchema.safeParse(entry);
      if (!parsed.success) {
        throw new StorageValidationError('invalid AI translation entry');
      }
      // Clamp future timestamps and skip entries that are already expired.
      const stamped = Math.min(parsed.data.at, at);
      if (at - stamped >= AI_TRANSLATION_TTL_MS) {
        continue;
      }
      incoming.set(cacheKey, {
        translation: parsed.data.translation,
        at: stamped,
      });
    }
    if (incoming.size === 0) {
      return;
    }

    await serialize(async () => {
      const key = aiTranslationKey(videoId);
      let raw: unknown;
      try {
        raw = await readValue(key);
      } catch (error) {
        throw new StorageReadError(key, error);
      }

      const current = aiTranslationCacheSchema.safeParse(raw);
      const merged = new Map<string, AiTranslationEntry>();
      if (current.success) {
        for (const [cacheKey, entry] of Object.entries(
          freshAiEntries(current.data.entries, at),
        )) {
          merged.set(cacheKey, entry);
        }
      }
      for (const [cacheKey, entry] of incoming) {
        merged.set(cacheKey, entry);
      }

      const capped = [...merged.entries()]
        .sort(([, left], [, right]) => right.at - left.at)
        .slice(0, MAX_AI_TRANSLATION_ENTRIES);

      const cache: AiTranslationCache = {
        version: AI_TRANSLATION_VERSION,
        updatedAt: at,
        entries: Object.fromEntries(capped),
      };
      const parsedCache = aiTranslationCacheSchema.safeParse(cache);
      if (!parsedCache.success) {
        throw new StorageValidationError('invalid AI translation cache');
      }

      // List sibling cache documents for the per-video cap. The in-memory
      // index is loaded once; eviction order doubles as the quota fallback.
      const cacheIndex = await loadAiCacheIndex();
      const victims: string[] = [];
      if (cacheIndex !== null) {
        const siblings = [...cacheIndex.entries()]
          .filter(([storageKey]) => storageKey !== key)
          .sort(([, left], [, right]) => left - right);
        victims.push(...siblings.map(([storageKey]) => storageKey));

        const projected =
          cacheIndex.size + (cacheIndex.has(key) ? 0 : 1);
        const excess = projected - MAX_AI_TRANSLATION_VIDEOS;
        for (let index = 0; index < excess; index += 1) {
          const victim = victims.shift();
          if (victim === undefined) {
            break;
          }
          try {
            await area.remove(victim);
            cacheIndex.delete(victim);
          } catch {
            // Keep it in the index; the document still occupies storage.
          }
        }
      }

      for (;;) {
        try {
          await area.set({ [key]: parsedCache.data });
          aiCacheIndex?.set(key, at);
          return;
        } catch (error) {
          if (!isQuotaError(error)) {
            throw error;
          }
          // Cache bytes are expendable: evict the oldest sibling and retry
          // before reporting a quota failure to the caller.
          const victim = victims.shift();
          if (victim === undefined) {
            throw new StorageQuotaError('chrome.storage.local quota exceeded');
          }
          try {
            await area.remove(victim);
            cacheIndex?.delete(victim);
          } catch {
            // Retry the write; if removal keeps failing, the next quota error
            // consumes the next victim or reports the failure.
          }
        }
      }
    });
  }

  async function clearAiTranslations(): Promise<void> {
    await ensureConfigured();
    await serialize(async () => {
      const all = await readAll();
      if (all === null) {
        throw new StorageReadError(`${AI_TRANSLATION_KEY_PREFIX}*`);
      }
      const keys = Object.keys(all).filter((key) =>
        key.startsWith(AI_TRANSLATION_KEY_PREFIX),
      );
      if (keys.length > 0) {
        await area.remove(keys);
      }
      aiCacheIndex = new Map();
    });
  }

  async function getVideo(videoId: string): Promise<VideoRecord | null> {
    await ensureConfigured();
    const key = videoKey(videoId);

    let raw: unknown;
    try {
      raw = await readValue(key);
    } catch (error) {
      throw new StorageReadError(key, error);
    }

    const parsed = videoRecordSchema.safeParse(raw);
    if (parsed.success && parsed.data.videoId === videoId) {
      return parsed.data;
    }
    if (raw !== undefined) {
      await dropVideoIfInvalid(videoId, key);
    }
    return null;
  }

  async function putVideo(video: VideoRecord): Promise<void> {
    await ensureConfigured();
    const parsed = videoRecordSchema.safeParse(video);
    if (!parsed.success) {
      throw new StorageValidationError('invalid video record');
    }
    const value: VideoRecord = parsed.data;
    const incomingBytes = byteSize(videoKey(value.videoId), value);

    if (incomingBytes > maxVideoBytes) {
      throw new StorageQuotaError('video exceeds the local video byte cap');
    }
    if (maxVideos < 1) {
      throw new StorageQuotaError('the video cap must allow at least one video');
    }

    await serialize(async () => {
      const index = await loadIndex();
      let videoIds = [...index.videoIds];
      const others = videoIds.filter((id) => id !== value.videoId);
      const opened = await readLastOpened(others);
      const candidates = oldestFirst(others, opened);

      // `QUOTA_BYTES` is the whole-area budget (~10 MB). The 5 MB video cap
      // only covers `video:*` records, so check both when the area exposes
      // its limit: progress keys plus index/settings otherwise eat into the
      // budget unnoticed.
      const quotaBytes = typeof area.QUOTA_BYTES === 'number' ? area.QUOTA_BYTES : undefined;
      const ownBytes = await measureKeysBytes([videoKey(value.videoId)]);
      let totalBytes = quotaBytes === undefined ? null : await measureTotalBytes();

      let projectedCount = others.length + 1;
      let otherBytes = await measureKeysBytes(others.map(videoKey));

      const exceedsCaps = (): boolean => {
        if (projectedCount > maxVideos || otherBytes + incomingBytes > maxVideoBytes) {
          return true;
        }
        return (
          quotaBytes !== undefined &&
          totalBytes !== null &&
          totalBytes - ownBytes + incomingBytes > quotaBytes
        );
      };

      while (candidates.length > 0 && exceedsCaps()) {
        const victim = candidates.shift();
        if (victim === undefined) {
          break;
        }
        await area.remove([
          videoKey(victim),
          progressKey(victim),
          aiTranslationKey(victim),
        ]);
        aiCacheIndex?.delete(aiTranslationKey(victim));
        videoIds = videoIds.filter((id) => id !== victim);
        projectedCount -= 1;
        otherBytes = await measureKeysBytes(
          videoIds.filter((id) => id !== value.videoId).map(videoKey),
        );
        if (quotaBytes !== undefined) {
          totalBytes = await measureTotalBytes();
        }
      }

      if (exceedsCaps()) {
        throw new StorageQuotaError('video does not fit the local storage caps');
      }

      if (!videoIds.includes(value.videoId)) {
        videoIds = [...videoIds, value.videoId];
      }
      let nextIndex: Index = { ...index, version: INDEX_VERSION, videoIds };

      let sweptOrphans = false;
      for (;;) {
        try {
          await area.set({ [videoKey(value.videoId)]: value, [INDEX_KEY]: nextIndex });
          return;
        } catch (error) {
          if (!isQuotaError(error)) {
            throw error;
          }

          // Dead video keys the index lost track of can consume the space we
          // need. Drop them once and retry before touching a live video.
          if (!sweptOrphans) {
            sweptOrphans = true;
            if (await sweepOrphanVideos(nextIndex.videoIds)) {
              continue;
            }
          }

          // Our byte estimate can disagree with Chrome's JSON accounting.
          // Evict the next-oldest video (never the one being written) and
          // retry until the write fits or nothing is left to evict.
          const remaining = nextIndex.videoIds.filter((id) => id !== value.videoId);
          if (remaining.length === 0) {
            // The atomic write failed, so the new record is not on disk and
            // the old one (if any) is untouched. Only keep the id in the
            // index when a valid record is actually stored; otherwise the
            // index would list a phantom video that can never be opened.
            const keepNewId = await hasStoredVideo(value.videoId);
            const recovered: Index = {
              ...nextIndex,
              videoIds: keepNewId
                ? nextIndex.videoIds
                : nextIndex.videoIds.filter((id) => id !== value.videoId),
            };
            if (!sameIds(recovered.videoIds, index.videoIds)) {
              try {
                await area.set({ [INDEX_KEY]: recovered });
              } catch {
                // The index is still stale, but the video write already failed.
              }
            }
            throw new StorageQuotaError('chrome.storage.local quota exceeded');
          }
          const remainingOpened = await readLastOpened(remaining);
          const victim = oldestFirst(remaining, remainingOpened)[0];
          if (victim === undefined) {
            throw new StorageQuotaError('chrome.storage.local quota exceeded');
          }
          await area.remove([videoKey(victim), progressKey(victim), aiTranslationKey(victim)]);
          aiCacheIndex?.delete(aiTranslationKey(victim));
          nextIndex = {
            ...nextIndex,
            videoIds: nextIndex.videoIds.filter((id) => id !== victim),
          };
        }
      }
    });
  }

  async function removeVideo(videoId: string): Promise<void> {
    await ensureConfigured();

    await serialize(async () => {
      await area.remove([videoKey(videoId), progressKey(videoId), aiTranslationKey(videoId)]);
      aiCacheIndex?.delete(aiTranslationKey(videoId));
      const index = await loadIndex();
      if (!index.videoIds.includes(videoId)) {
        return;
      }
      await area.set({
        [INDEX_KEY]: {
          ...index,
          videoIds: index.videoIds.filter((id) => id !== videoId),
        },
      });
    });
  }

  async function getProgress(videoId: string): Promise<Progress | null> {
    await ensureConfigured();
    const key = progressKey(videoId);

    let raw: unknown;
    try {
      raw = await readValue(key);
    } catch (error) {
      throw new StorageReadError(key, error);
    }

    const parsed = progressSchema.safeParse(raw);
    if (parsed.success) {
      return parsed.data;
    }
    if (raw !== undefined) {
      await dropProgressIfInvalid(key);
    }
    return null;
  }

  function enqueueProgress(videoId: string, value: Progress): void {
    if (!videoIdSchema.safeParse(videoId).success) {
      throw new StorageValidationError(`invalid video id: ${videoId}`);
    }
    const parsed = progressSchema.safeParse(value);
    if (!parsed.success) {
      throw new StorageValidationError('invalid progress');
    }
    queued.set(progressKey(videoId), parsed.data);
  }

  async function flush(): Promise<FlushResult> {
    await ensureConfigured();
    if (queued.size === 0) {
      await writeChain;
      return { dropped: [] };
    }

    const batch = new Map(queued);
    queued.clear();

    return serialize(async () => {
      const items: Record<string, unknown> = {};
      const dropped: string[] = [];
      for (const [key, value] of batch) {
        const parsed = progressSchema.safeParse(value);
        if (parsed.success) {
          items[key] = parsed.data;
        } else {
          dropped.push(key);
        }
      }
      if (Object.keys(items).length === 0) {
        return { dropped };
      }

      try {
        await area.set(items);
      } catch (error) {
        // Keep the batch for the next flush; values queued while this write
        // was in flight are newer and must win over the retried ones.
        for (const [key, value] of Object.entries(items)) {
          if (!queued.has(key)) {
            queued.set(key, value);
          }
        }
        throw error;
      }
      return { dropped };
    });
  }

  async function getBytesInUse(): Promise<number | null> {
    await ensureConfigured();
    return measureTotalBytes();
  }

  function isFresh(video: Pick<VideoRecord, 'transcript'>, parserVersion: number): boolean {
    return isTranscriptFresh(video, nowMs(), parserVersion);
  }

  return {
    getIndex,
    saveIndex,
    updateSettings,
    getAiKey,
    setAiKey,
    getAiTranslations,
    putAiTranslations,
    clearAiTranslations,
    getVideo,
    putVideo,
    removeVideo,
    getProgress,
    enqueueProgress,
    flush,
    getBytesInUse,
    isFresh,
  };
}

let defaultStorage: RiffStorage | null = null;

/**
 * Default adapter bound to `chrome.storage.local`. Only call this inside the
 * extension; tests inject a fake area through `createRiffStorage`.
 */
export function getRiffStorage(): RiffStorage {
  if (defaultStorage !== null) {
    return defaultStorage;
  }
  const chromeApi = (
    globalThis as {
      chrome?: { storage?: { local?: StorageAreaLike } };
    }
  ).chrome;
  const area = chromeApi?.storage?.local;
  if (!area) {
    throw new Error('chrome.storage.local is unavailable');
  }
  defaultStorage = createRiffStorage(area);
  return defaultStorage;
}
