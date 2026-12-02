/**
 * Persistent per-video AI translation cache (ticket #36).
 *
 * The storage layer owns validation, TTL and LRU caps. This module keeps the
 * panel fast: one read per video seeds the existing session cache, and new
 * translations are written behind a short debounce. A `pagehide` /
 * `visibilitychange` flush is registered by the companion hook.
 */

import { getRiffStorage, type AiTranslationEntry } from '@/lib/storage';

import {
  resetAiTranslationSessionCache,
  writeAiTranslationCache,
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
/** One load per video; every config's entries are seeded into the session. */
const loads = new Map<string, Promise<void>>();
/** Invalidates in-flight loads after a clear. */
let cacheGeneration = 0;

/**
 * Read a video's persistent cache once and merge it into the session cache.
 * A failed read is retried by the next translation request and never blocks
 * the request itself.
 */
export function ensureAiTranslationCacheLoaded(videoId: string): Promise<void> {
  const existing = loads.get(videoId);
  if (existing !== undefined) {
    return existing;
  }

  const generation = cacheGeneration;
  let succeeded = false;
  const load = (async () => {
    try {
      const cache = await getRiffStorage().getAiTranslations(videoId);
      if (generation !== cacheGeneration) {
        // The user cleared the cache while this read was in flight.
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
  flushing = flushing.then(async () => {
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
  cacheGeneration += 1;
  if (pending !== null && pending.timer !== null) {
    clearTimeout(pending.timer);
  }
  pending = null;
  loads.clear();
  resetAiTranslationSessionCache();

  // Let an already-running write finish before deleting, otherwise it could
  // recreate the document just after the clear.
  await flushing;
  await getRiffStorage().clearAiTranslations();
}
