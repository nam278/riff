/**
 * Lazy per-segment translations for the riff list (issue #22).
 *
 * YouTube cues come from the active card's single `tlang=vi` fetch, so every
 * riff can show Vietnamese without scrolling. On-device and AI translations are
 * queued for the rows currently in view (the active riff stays the card's job),
 * one at a time, and cached for the panel session so scrolling back never
 * re-translates.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { AiConfig } from '@/features/ai/hooks/useAiConfig';
import {
  aiFailureKind,
  isAiAbortError,
  isAiFailureKind,
  type AiFailureKind,
} from '@/lib/ai';
import type { Segment } from '@/lib/messages';
import {
  AI_TRANSLATION_BATCH_MAX,
  listUsesYoutubeCues,
  nextAiContextTargets,
  orderSegmentTranslationQueue,
  previousSegmentText,
  readOnDeviceTranslation,
  segmentTranslationsFromCues,
  sharedTranslatorClient,
  writeOnDeviceTranslation,
  type ResolvedTranslationSource,
  type RiffTranslationStatus,
  type TranslationFailure,
  type TranslationSource,
  type TranslatorClient,
} from '@/lib/translation';

import {
  translateBatchWithAiCache,
  translateWithAiCache,
} from '../ai-translation-cache';

type UseSegmentTranslationsInput = {
  enabled: boolean;
  source: TranslationSource;
  /** What the active card actually resolved: on-device, YouTube or AI. */
  resolvedSource: ResolvedTranslationSource | null;
  activeStatus: RiffTranslationStatus;
  /** Why the active card failed; fatal AI failures also stop row requests. */
  activeFailure: TranslationFailure | null;
  videoId: string | null;
  segments: Segment[];
  activeId: string | null;
  visibleIds: readonly string[];
  youtubeCues: Segment[] | null;
  /** The active riff's translation from the card; reused for its list row. */
  activeTranslation: string | null;
  ai: AiConfig;
};

export type SegmentTranslations = {
  translations: ReadonlyMap<string, string>;
  pending: ReadonlySet<string>;
};

const EMPTY: SegmentTranslations = {
  translations: new Map(),
  pending: new Set(),
};

/** Failures that would repeat for every visible row; stop the queue. */
const AI_FATAL: ReadonlySet<AiFailureKind> = new Set([
  'not-configured',
  'unauthorized',
  'forbidden',
  'rate-limited',
  'no-model',
  'server',
  'network',
  'failed',
]);

type QueueItem = {
  id: string;
  text: string;
  /** Previous English sentence, used only for AI context. */
  context: string;
};

export function useSegmentTranslations(
  input: UseSegmentTranslationsInput,
): SegmentTranslations {
  const {
    enabled,
    source,
    resolvedSource,
    activeStatus,
    activeFailure,
    videoId,
    segments,
    activeId,
    visibleIds,
    youtubeCues,
    activeTranslation,
    ai,
  } = input;

  const clientRef = useRef<TranslatorClient | null | undefined>(undefined);
  if (clientRef.current === undefined) {
    clientRef.current = sharedTranslatorClient();
  }
  const resolvedSourceRef = useRef(resolvedSource);
  resolvedSourceRef.current = resolvedSource;
  const aiRef = useRef(ai);
  aiRef.current = ai;
  const videoIdRef = useRef(videoId);
  videoIdRef.current = videoId;

  const [translated, setTranslated] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  /** Read by the prefetch planner without making it re-run on every row. */
  const translatedRef = useRef(translated);
  translatedRef.current = translated;

  const generationRef = useRef(0);
  const queueRef = useRef<QueueItem[]>([]);
  const enqueuedRef = useRef(new Set<string>());
  const failedRef = useRef(new Set<string>());
  const fatalRef = useRef(false);
  const drainingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  /** AI rows requested by the current prefetch batch (in flight only). */
  const prefetchedRef = useRef(new Set<string>());
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const prefetchIdsRef = useRef<readonly string[]>([]);
  /** `${generation}:${activeId}` so one batch runs per active riff. */
  const prefetchAttemptRef = useRef<string | null>(null);
  /**
   * Abort the in-flight batch and release its rows immediately. A batch that
   * was aborted or replaced has not delivered translations, so its ids must
   * stay eligible for the visible-row queue and the next planner.
   */
  const clearPrefetchBatch = useCallback(() => {
    prefetchAbortRef.current?.abort();
    prefetchAbortRef.current = null;
    for (const id of prefetchIdsRef.current) {
      prefetchedRef.current.delete(id);
    }
    prefetchIdsRef.current = [];
  }, []);
  const aiRevision = source === 'ai' ? ai.revision : 0;

  // A new video/toggle/source/AI config invalidates rows still waiting. The
  // shared session cache is keyed by config + text, so completed rows survive.
  useEffect(() => {
    generationRef.current += 1;
    queueRef.current = [];
    enqueuedRef.current.clear();
    failedRef.current.clear();
    fatalRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    clearPrefetchBatch();
    prefetchedRef.current.clear();
    prefetchAttemptRef.current = null;
    setTranslated(new Map());
    setPending(new Set());
  }, [aiRevision, clearPrefetchBatch, enabled, source, videoId]);

  // Unmount must not leave a prefetch batch running for a closed panel. The
  // attempt marker resets too so StrictMode's remount starts a fresh batch.
  useEffect(
    () => () => {
      clearPrefetchBatch();
      prefetchAttemptRef.current = null;
    },
    [clearPrefetchBatch],
  );

  // A successful active retry means the provider is reachable again; let the
  // rows retry instead of staying English until the next config change.
  const previousActiveStatusRef = useRef(activeStatus);
  useEffect(() => {
    if (previousActiveStatusRef.current !== 'ready' && activeStatus === 'ready') {
      fatalRef.current = false;
      // A successful active retry means the provider is reachable again; let
      // rows that failed under the previous fatal state retry too.
      failedRef.current.clear();
    }
    previousActiveStatusRef.current = activeStatus;
  }, [activeStatus]);

  // Seed the active card's result into the list so switching riffs never
  // re-translates the old one.
  useEffect(() => {
    if (!enabled || !videoId || !activeId || activeTranslation === null) {
      return;
    }
    const segment = segments.find((item) => item.id === activeId);
    if (!segment) {
      return;
    }

    if (resolvedSource === 'on-device') {
      writeOnDeviceTranslation(segment.text, activeTranslation);
    } else if (resolvedSource !== 'ai') {
      return;
    }

    setTranslated((previous) => {
      if (previous.get(activeId) === activeTranslation) {
        return previous;
      }
      const next = new Map(previous);
      next.set(activeId, activeTranslation);
      return next;
    });
  }, [activeId, activeTranslation, enabled, resolvedSource, segments, videoId]);

  const drain = useCallback(() => {
    if (drainingRef.current) {
      return;
    }

    drainingRef.current = true;
    void (async () => {
      let controller: AbortController | null = null;
      try {
        if (resolvedSourceRef.current === 'ai') {
          if (fatalRef.current) {
            return;
          }
          const generation = generationRef.current;
          controller = new AbortController();
          // Register before the first await: switching source, disabling
          // translation or deleting the key must abort this drain even while
          // the catalog request is still pending.
          abortRef.current = controller;
          const stale = () =>
            controller?.signal.aborted === true ||
            generation !== generationRef.current ||
            resolvedSourceRef.current !== 'ai';

          const config = await aiRef.current.getRequestConfig();
          if (stale()) {
            return;
          }
          if (!config) {
            queueRef.current = [];
            enqueuedRef.current.clear();
            return;
          }

          const activeVideoId = videoIdRef.current;
          if (activeVideoId === null) {
            queueRef.current = [];
            enqueuedRef.current.clear();
            return;
          }

          while (queueRef.current.length > 0) {
            const itemGeneration = generationRef.current;
            const item = queueRef.current.shift();
            if (!item) {
              break;
            }
            enqueuedRef.current.delete(item.id);
            if (stale() || itemGeneration !== generationRef.current) {
              break;
            }
            if (failedRef.current.has(item.id)) {
              continue;
            }

            setPending((previous) => {
              if (previous.has(item.id)) {
                return previous;
              }
              const next = new Set(previous);
              next.add(item.id);
              return next;
            });
            try {
              const translation = await translateWithAiCache({
                videoId: activeVideoId,
                provider: config.provider,
                model: config.model,
                effort: config.effort,
                apiKey: config.apiKey,
                sessionId: aiRef.current.sessionId,
                text: item.text,
                context: item.context,
                signal: controller.signal,
                shouldRecord: () => !stale(),
              });
              if (stale() || itemGeneration !== generationRef.current) {
                break;
              }
              if (translation === null) {
                failedRef.current.add(item.id);
                continue;
              }
              setTranslated((previous) => {
                const next = new Map(previous);
                next.set(item.id, translation);
                return next;
              });
            } catch (error) {
              if (
                stale() ||
                itemGeneration !== generationRef.current ||
                isAiAbortError(error)
              ) {
                break;
              }
              failedRef.current.add(item.id);
              if (AI_FATAL.has(aiFailureKind(error))) {
                fatalRef.current = true;
                queueRef.current = [];
                enqueuedRef.current.clear();
                clearPrefetchBatch();
                break;
              }
            } finally {
              setPending((previous) => {
                if (!previous.has(item.id)) {
                  return previous;
                }
                const next = new Set(previous);
                next.delete(item.id);
                return next;
              });
            }
          }
          return;
        }

        const client = clientRef.current;
        if (!client) {
          return;
        }

        const availability = await client.availability();
        if (availability !== 'available') {
          // The card owns the download/retry flow. Drop the queue so a later
          // status change can enqueue the visible rows again.
          queueRef.current = [];
          enqueuedRef.current.clear();
          return;
        }

        while (queueRef.current.length > 0) {
          const generation = generationRef.current;
          const item = queueRef.current.shift();
          if (!item) {
            break;
          }
          enqueuedRef.current.delete(item.id);
          if (generation !== generationRef.current) {
            break;
          }

          const cached = readOnDeviceTranslation(item.text);
          if (cached !== undefined) {
            setTranslated((previous) => {
              if (previous.get(item.id) === cached) {
                return previous;
              }
              const next = new Map(previous);
              next.set(item.id, cached);
              return next;
            });
            continue;
          }

          setPending((previous) => {
            if (previous.has(item.id)) {
              return previous;
            }
            const next = new Set(previous);
            next.add(item.id);
            return next;
          });
          try {
            const text = await client.translate(item.text);
            if (generation !== generationRef.current) {
              break;
            }
            writeOnDeviceTranslation(item.text, text);
            setTranslated((previous) => {
              const next = new Map(previous);
              next.set(item.id, text);
              return next;
            });
          } catch {
            // Keep the row in English; the active card owns error and retry.
          } finally {
            setPending((previous) => {
              if (!previous.has(item.id)) {
                return previous;
              }
              const next = new Set(previous);
              next.delete(item.id);
              return next;
            });
          }
        }
      } finally {
        if (controller === null || abortRef.current === controller) {
          abortRef.current = null;
        }
        drainingRef.current = false;
        if (queueRef.current.length > 0) {
          drain();
        }
      }
    })();
  }, [clearPrefetchBatch]);

  // Switching riffs abandons the previous warm batch. Clear it before the
  // visible-row queue runs so those rows can be translated on screen again.
  const prefetchActiveRef = useRef(activeId);
  useEffect(() => {
    if (prefetchActiveRef.current === activeId) {
      return;
    }
    prefetchActiveRef.current = activeId;
    clearPrefetchBatch();
  }, [activeId, clearPrefetchBatch]);

  // `auto` keeps the YouTube cue map as the list's primary source and only
  // queues cue-missing rows for the on-device fallback. An explicit YouTube
  // source keeps its no-fallback list behavior.
  const youtubeListCues =
    enabled && listUsesYoutubeCues(source, resolvedSource, youtubeCues !== null)
      ? youtubeCues
      : null;
  const youtubeTranslations = useMemo(() => {
    if (youtubeListCues === null) {
      return null;
    }
    return segmentTranslationsFromCues(segments, youtubeListCues);
  }, [segments, youtubeListCues]);

  useEffect(() => {
    if (!enabled || !videoId || segments.length === 0) {
      return;
    }
    const aiRows = resolvedSource === 'ai';
    const onDeviceRows =
      resolvedSource === 'on-device' ||
      (source === 'auto' && youtubeTranslations !== null);
    if (!aiRows && !onDeviceRows) {
      return;
    }
    // The active card goes first; wait only while it is still working. A
    // failed active request must not freeze the list, unless the failure is
    // fatal for every request (key, quota, server) or a row already hit one.
    const activeFatal =
      resolvedSource === 'ai' &&
      activeFailure !== null &&
      isAiFailureKind(activeFailure) &&
      AI_FATAL.has(activeFailure);
    if (fatalRef.current || activeFatal) {
      return;
    }
    if (
      resolvedSource === 'ai' &&
      activeId !== null &&
      activeStatus === 'checking'
    ) {
      return;
    }

    if (activeId) {
      queueRef.current = queueRef.current.filter(
        (item) => item.id !== activeId,
      );
      enqueuedRef.current.delete(activeId);
    }

    const youtubeCovered =
      source === 'auto' && youtubeTranslations !== null
        ? new Set(youtubeTranslations.keys())
        : null;
    const queue = orderSegmentTranslationQueue({
      segments,
      activeId,
      visibleIds,
      translated: new Set([
        ...translated.keys(),
        ...(youtubeCovered ?? []),
      ]),
      // Prefetched rows are either in this batch or already handled; do not
      // request them again just because scrolling made them visible.
      enqueued: new Set([...enqueuedRef.current, ...prefetchedRef.current]),
    })
      .map((item) => ({
        ...item,
        context: previousSegmentText(segments, item.id),
      }))
      .filter((item) => !failedRef.current.has(item.id));

    for (const item of queue) {
      const cached =
        resolvedSource === 'ai'
          ? undefined
          : readOnDeviceTranslation(item.text);
      if (cached !== undefined) {
        setTranslated((previous) => {
          if (previous.get(item.id) === cached) {
            return previous;
          }
          const next = new Map(previous);
          next.set(item.id, cached);
          return next;
        });
        continue;
      }
      enqueuedRef.current.add(item.id);
      queueRef.current.push(item);
    }

    if (queueRef.current.length > 0) {
      drain();
    }
  }, [
    activeFailure,
    activeId,
    activeStatus,
    drain,
    enabled,
    resolvedSource,
    segments,
    source,
    translated,
    videoId,
    visibleIds,
    youtubeTranslations,
  ]);

  // After the active riff settles, warm the next three AI rows in one batch,
  // even when they are below the viewport. Visible rows belong to the queue
  // above; a failed batch falls back per sentence and still stops on a fatal
  // provider failure.
  useEffect(() => {
    if (!enabled || !videoId || !activeId) {
      return;
    }
    if (resolvedSource !== 'ai' || activeStatus === 'checking') {
      return;
    }
    const activeFatal =
      activeFailure !== null &&
      isAiFailureKind(activeFailure) &&
      AI_FATAL.has(activeFailure);
    if (fatalRef.current || activeFatal) {
      clearPrefetchBatch();
      return;
    }

    const attemptKey = `${generationRef.current}:${activeId}`;
    if (prefetchAttemptRef.current === attemptKey) {
      return;
    }
    prefetchAttemptRef.current = attemptKey;

    // A previous active's batch is stale once this one starts; releasing its
    // ids here keeps the planner from skipping rows it never delivered.
    clearPrefetchBatch();

    const generation = generationRef.current;
    const skipIds = new Set<string>([
      activeId,
      ...visibleIds,
      ...translatedRef.current.keys(),
      ...enqueuedRef.current,
      ...prefetchedRef.current,
    ]);
    const targets = nextAiContextTargets(
      segments,
      activeId,
      AI_TRANSLATION_BATCH_MAX,
      skipIds,
    );
    if (targets.length === 0) {
      // Nothing to warm now; release the attempt so a later segment/visible
      // change in this generation can still plan a batch.
      if (prefetchAttemptRef.current === attemptKey) {
        prefetchAttemptRef.current = null;
      }
      return;
    }

    const controller = new AbortController();
    prefetchAbortRef.current = controller;
    prefetchIdsRef.current = targets.map((target) => target.id);
    for (const target of targets) {
      prefetchedRef.current.add(target.id);
    }
    // A newer batch owns the ref; never clear markers it just added.
    const ownsBatch = () => prefetchAbortRef.current === controller;
    const releaseBatch = () => {
      if (!ownsBatch()) {
        return;
      }
      for (const id of prefetchIdsRef.current) {
        prefetchedRef.current.delete(id);
      }
      prefetchIdsRef.current = [];
    };
    // An aborted batch is not an attempt; returning to this riff may retry.
    const releaseAttempt = () => {
      if (prefetchAttemptRef.current === attemptKey) {
        prefetchAttemptRef.current = null;
      }
    };
    const stale = () =>
      controller.signal.aborted ||
      generation !== generationRef.current ||
      resolvedSourceRef.current !== 'ai' ||
      videoIdRef.current !== videoId;

    void (async () => {
      try {
        const config = await aiRef.current.getRequestConfig();
        if (stale() || config === null) {
          releaseBatch();
          releaseAttempt();
          return;
        }
        const translations = await translateBatchWithAiCache({
          videoId,
          provider: config.provider,
          model: config.model,
          effort: config.effort,
          apiKey: config.apiKey,
          sessionId: aiRef.current.sessionId,
          targets,
          signal: controller.signal,
          fallbackToSingles: true,
        });
        if (stale()) {
          releaseBatch();
          releaseAttempt();
          return;
        }

        // The batch is done: its ids are no longer in flight. Successful rows
        // move into the translated map, failed rows stay eligible for the
        // visible-row queue.
        releaseBatch();
        const warmed = new Map<string, string>();
        targets.forEach((target, index) => {
          const translation = translations[index];
          if (translation !== null && translation !== undefined) {
            warmed.set(target.id, translation);
          }
        });
        if (warmed.size === 0) {
          return;
        }
        setTranslated((previous) => {
          let next: Map<string, string> | null = null;
          for (const [id, translation] of warmed) {
            if (previous.get(id) === translation) {
              continue;
            }
            next ??= new Map(previous);
            next.set(id, translation);
          }
          return next ?? previous;
        });
      } catch (error) {
        releaseBatch();
        if (
          stale() ||
          isAiAbortError(error) ||
          generation !== generationRef.current
        ) {
          releaseAttempt();
          return;
        }
        if (isAiFailureKind(error) && AI_FATAL.has(aiFailureKind(error))) {
          // The retry path clears fatalRef; the next ready active riff warms
          // its rows again.
          fatalRef.current = true;
          queueRef.current = [];
          enqueuedRef.current.clear();
          releaseAttempt();
          clearPrefetchBatch();
        }
      } finally {
        if (prefetchAbortRef.current === controller) {
          prefetchAbortRef.current = null;
        }
      }
    })();
  }, [
    activeFailure,
    activeId,
    activeStatus,
    clearPrefetchBatch,
    enabled,
    resolvedSource,
    segments,
    videoId,
    visibleIds,
  ]);

  return useMemo(() => {
    if (!enabled) {
      return EMPTY;
    }

    if (youtubeTranslations) {
      if (source !== 'auto') {
        const translations = new Map(youtubeTranslations);
        if (activeId && activeTranslation) {
          translations.set(activeId, activeTranslation);
        }
        return { translations, pending: EMPTY.pending };
      }

      // Auto keeps cue-backed rows on YouTube and fills only the gaps with the
      // on-device fallback.
      const translations = new Map(translated);
      for (const [id, text] of youtubeTranslations) {
        translations.set(id, text);
      }
      if (activeId && activeTranslation) {
        translations.set(activeId, activeTranslation);
      }
      let pendingView: ReadonlySet<string> = pending;
      if (
        activeId &&
        !translations.has(activeId) &&
        (activeStatus === 'checking' || activeStatus === 'downloading')
      ) {
        const withActive = new Set(pending);
        withActive.add(activeId);
        pendingView = withActive;
      }
      return { translations, pending: pendingView };
    }

    const translations = new Map(translated);
    if (activeId && activeTranslation) {
      translations.set(activeId, activeTranslation);
    }
    let pendingView: ReadonlySet<string> = pending;
    if (
      activeId &&
      !translations.has(activeId) &&
      (activeStatus === 'checking' || activeStatus === 'downloading')
    ) {
      const withActive = new Set(pending);
      withActive.add(activeId);
      pendingView = withActive;
    }
    return { translations, pending: pendingView };
  }, [
    activeId,
    activeStatus,
    activeTranslation,
    enabled,
    pending,
    source,
    translated,
    youtubeTranslations,
  ]);
}
