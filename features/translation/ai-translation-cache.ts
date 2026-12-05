/**
 * Persistent per-video AI translation cache and the request→cache seam shared
 * by the active riff and the visible rows (ticket #36).
 *
 * The storage layer owns validation, TTL and LRU caps. This module keeps the
 * panel fast: each context seeds its session cache once per video, then
 * refreshes the persistent document on a session miss so the panel and the
 * background can see each other's entries. Writes are debounced for visible
 * rows; the active riff flushes immediately, and a `pagehide` /
 * `visibilitychange` flush is registered by the companion hook.
 */

import { getRiffStorage, type AiTranslationEntry } from '@/lib/storage';
import type { AiModel, AiProvider } from '@/lib/ai';

import {
  aiTranslationCacheKey,
  readAiTranslationCache,
  requestAiTranslation,
  requestAiTranslationBatch,
  resetAiTranslationSessionCache,
  writeAiTranslationCache,
  type AiTranslationBatchTarget,
} from './ai-translation';

const WRITE_DELAY_MS = 1000;

type PendingWrite = {
  videoId: string;
  entries: Map<string, AiTranslationEntry>;
  timer: ReturnType<typeof setTimeout> | null;
};

let pending: PendingWrite | null = null;
/** Writes are serialized so a clear cannot race an in-flight debounce flush. */
let flushing: Promise<void> = Promise.resolve();
/** One load per context; a session miss forces a refresh of the video's document. */
const loads = new Map<string, Promise<void>>();
/** Makes a forced refresh win over an older in-flight load. */
const loadSequences = new Map<string, number>();
/** Invalidates in-flight loads/writes after a clear or video deletion. */
let cacheGeneration = 0;

/** Current cache generation, exposed as a test seam for stale-result cases. */
export function getAiTranslationCacheGeneration(): number {
  return cacheGeneration;
}

/** Drop pending/running state and session entries after a cache mutation. */
function invalidateCacheMemory(): void {
  cacheGeneration += 1;
  if (pending !== null && pending.timer !== null) {
    clearTimeout(pending.timer);
  }
  pending = null;
  loads.clear();
  loadSequences.clear();
  resetAiTranslationSessionCache();
}

/**
 * Reset the in-memory cache after another context cleared or deleted cache
 * documents. The storage layer stays the source of truth; this only drops
 * stale session data and invalidates in-flight writes.
 */
export function invalidateAiTranslationCacheMemory(): void {
  invalidateCacheMemory();
}

/**
 * Read a video's persistent cache and merge it into the session cache. A
 * context loads once; `refresh` supersedes the existing read so a miss can
 * pick up an entry another context persisted. A discarded refresh cannot seed
 * after a newer one, and a failed read is retried by the next miss.
 */
export function ensureAiTranslationCacheLoaded(
  videoId: string,
  options: { refresh?: boolean } = {},
): Promise<void> {
  if (options.refresh) {
    // The side panel and this background context each own a session cache.
    // A forced refresh on a miss lets one context see entries the other just
    // persisted without paying for a storage read on every session hit.
    loads.delete(videoId);
  }

  const existing = loads.get(videoId);
  if (existing !== undefined) {
    return existing;
  }

  const generation = cacheGeneration;
  const sequence = (loadSequences.get(videoId) ?? 0) + 1;
  loadSequences.set(videoId, sequence);
  let succeeded = false;
  const load = (async () => {
    try {
      const cache = await getRiffStorage().getAiTranslations(videoId);
      if (
        generation !== cacheGeneration ||
        loadSequences.get(videoId) !== sequence
      ) {
        // The user cleared the cache, or a newer refresh superseded this read.
        return;
      }
      if (cache !== null) {
        for (const [cacheKey, entry] of Object.entries(cache.entries)) {
          writeAiTranslationCache(cacheKey, entry.translation);
        }
      }
      succeeded = true;
    } catch {
      // The cache is best-effort; the live request still decides the outcome.
    }
  })();

  loads.set(videoId, load);
  void load.then(() => {
    if (!succeeded && loads.get(videoId) === load) {
      loads.delete(videoId);
    }
  });
  return load;
}

/** Queue one translation for the debounced per-video write. */
export function queueAiTranslationWrite(
  videoId: string,
  cacheKey: string,
  translation: string,
): void {
  if (!videoId || !cacheKey || translation.length === 0) {
    return;
  }

  if (pending !== null && pending.videoId !== videoId) {
    void flushAiTranslationWrites();
  }
  if (pending === null || pending.videoId !== videoId) {
    pending = { videoId, entries: new Map(), timer: null };
  }

  pending.entries.set(cacheKey, { translation, at: Date.now() });
  if (pending.timer === null && typeof setTimeout === 'function') {
    pending.timer = setTimeout(() => {
      if (pending !== null) {
        pending.timer = null;
      }
      void flushAiTranslationWrites();
    }, WRITE_DELAY_MS);
  }
}

/**
 * Record a completed translation only if the cache has not been cleared or a
 * video deleted since the request started. This keeps an in-flight response
 * from re-seeding the session cache or recreating `ai-translation:<id>` after
 * the learner clears the cache.
 */
export function recordAiTranslation(
  videoId: string,
  cacheKey: string,
  translation: string,
  generation: number,
): boolean {
  if (generation !== cacheGeneration) {
    return false;
  }
  writeAiTranslationCache(cacheKey, translation);
  queueAiTranslationWrite(videoId, cacheKey, translation);
  return true;
}

/**
 * One load → key → session read → request → record path shared by the active
 * riff and the visible-row queue. Keeping both on this helper prevents their
 * cache keys or write rules from drifting apart.
 */
export async function translateWithAiCache(input: {
  videoId: string;
  provider: AiProvider;
  model: AiModel;
  effort: string;
  apiKey: string;
  sessionId: string;
  text: string;
  /** Immediately preceding English sentence, used for context only. */
  context: string;
  signal?: AbortSignal;
  /** Skip persisting a result that became stale while the request was in flight. */
  shouldRecord?: () => boolean;
}): Promise<string | null> {
  const generation = cacheGeneration;
  const cacheKey = aiTranslationCacheKey({
    providerId: input.provider.id,
    modelId: input.model.id,
    effort: input.effort,
    providerBaseUrl: input.provider.chatBaseUrl,
    text: input.text,
    context: input.context,
  });

  // Session hits are free. On a miss, re-read the video's persistent document:
  // the panel and the background are separate contexts, so the other side may
  // have persisted this exact cache key after our first load.
  const cached = readAiTranslationCache(cacheKey);
  if (cached !== undefined) {
    return cached;
  }
  await ensureAiTranslationCacheLoaded(input.videoId, { refresh: true });
  const refreshed = readAiTranslationCache(cacheKey);
  if (refreshed !== undefined) {
    return refreshed;
  }

  const outcome = await requestAiTranslation({
    provider: input.provider,
    model: input.model,
    effort: input.effort,
    apiKey: input.apiKey,
    sessionId: input.sessionId,
    text: input.text,
    context: input.context,
    signal: input.signal,
  });
  if (
    outcome.translation !== null &&
    (input.shouldRecord === undefined || input.shouldRecord())
  ) {
    recordAiTranslation(
      input.videoId,
      outcome.cacheKey,
      outcome.translation,
      generation,
    );
  }
  return outcome.translation;
}

/**
 * Batch counterpart of `translateWithAiCache`: one load, one request for the
 * missing lines, one cache entry per sentence. When the caller opts in, a
 * malformed/failed batch falls back to the sequential single path; the page
 * subtitle leaves that off because its content script owns the fallback.
 */
export async function translateBatchWithAiCache(input: {
  videoId: string;
  provider: AiProvider;
  model: AiModel;
  effort: string;
  apiKey: string;
  sessionId: string;
  targets: readonly AiTranslationBatchTarget[];
  signal?: AbortSignal;
  /**
   * Fall back to per-sentence requests when the batch is invalid. The page
   * subtitle leaves this off because its content script owns the sequential
   * fallback; the panel opts in.
   */
  fallbackToSingles?: boolean;
}): Promise<Array<string | null>> {
  if (input.targets.length === 0) {
    return [];
  }

  const generation = cacheGeneration;
  const keys = input.targets.map((target) =>
    aiTranslationCacheKey({
      providerId: input.provider.id,
      modelId: input.model.id,
      effort: input.effort,
      providerBaseUrl: input.provider.chatBaseUrl,
      text: target.text,
      context: target.context,
    }),
  );
  const translations: Array<string | null> = keys.map(
    (key) => readAiTranslationCache(key) ?? null,
  );
  if (translations.every((translation) => translation !== null)) {
    return translations;
  }

  // One refresh covers every missing line: the panel and the background each
  // own a session map, so the other context may have persisted entries.
  await ensureAiTranslationCacheLoaded(input.videoId, { refresh: true });
  const missing: number[] = [];
  for (let index = 0; index < keys.length; index += 1) {
    if (translations[index] !== null) {
      continue;
    }
    const cached = readAiTranslationCache(keys[index]!);
    if (cached !== undefined) {
      translations[index] = cached;
    } else {
      missing.push(index);
    }
  }
  if (missing.length === 0) {
    return translations;
  }

  let batch: string[] | null = null;
  try {
    batch = await requestAiTranslationBatch({
      provider: input.provider,
      model: input.model,
      effort: input.effort,
      apiKey: input.apiKey,
      sessionId: input.sessionId,
      targets: missing.map((index) => input.targets[index]!),
      signal: input.signal,
    });
  } catch {
    batch = null;
  }

  if (batch !== null) {
    for (let offset = 0; offset < missing.length; offset += 1) {
      const translation = batch[offset];
      if (translation === undefined) {
        batch = null;
        break;
      }
      translations[missing[offset]!] = translation;
      recordAiTranslation(
        input.videoId,
        keys[missing[offset]!]!,
        translation,
        generation,
      );
    }
    if (batch !== null) {
      return translations;
    }
  }

  if (input.fallbackToSingles !== true) {
    return translations;
  }

  // The whole batch is invalid or the provider failed: fall back per line.
  for (const index of missing) {
    const target = input.targets[index]!;
    translations[index] = await translateWithAiCache({
      videoId: input.videoId,
      provider: input.provider,
      model: input.model,
      effort: input.effort,
      apiKey: input.apiKey,
      sessionId: input.sessionId,
      text: target.text,
      context: target.context,
      signal: input.signal,
    });
  }
  return translations;
}

/**
 * Forget one video after it is deleted. The session cache is keyed by
 * config+text rather than video id, so the safe move is to drop every session
 * entry; the next current-video request reloads its own disk document.
 */
export async function forgetAiTranslationVideo(
  videoId: string,
): Promise<void> {
  if (videoId.length === 0) {
    return;
  }
  invalidateCacheMemory();
  // Let an already-running write finish so the caller can delete the document
  // after this promise resolves without racing it.
  await flushing;
}

/** Apply the pending debounced write immediately (pagehide/visibility). */
export function flushAiTranslationWrites(): Promise<void> {
  if (pending !== null && pending.timer !== null) {
    clearTimeout(pending.timer);
    pending.timer = null;
  }

  const batch = pending;
  pending = null;
  if (batch === null || batch.entries.size === 0) {
    return flushing;
  }

  const videoId = batch.videoId;
  const entries = Object.fromEntries(batch.entries);
  const generation = cacheGeneration;
  flushing = flushing.then(async () => {
    // A clear/delete can land after the batch left `pending` but before this
    // write runs; never recreate a cache document that was just removed.
    if (generation !== cacheGeneration) {
      return;
    }
    try {
      await getRiffStorage().putAiTranslations(videoId, entries);
    } catch {
      // The next translation retries; a cache write must not surface an error.
    }
  });
  return flushing;
}

/**
 * Delete all persistent AI translations plus the in-memory copies, so the
 * panel does not keep serving a cleared cache. Pending writes are discarded.
 */
export async function clearPersistentAiTranslationCache(): Promise<void> {
  invalidateAiTranslationCacheMemory();

  // Let an already-running write finish before deleting, otherwise it could
  // recreate the document just after the clear.
  await flushing;
  await getRiffStorage().clearAiTranslations();
}
