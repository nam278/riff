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
  orderSegmentTranslationQueue,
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
  aiTranslationCacheKey,
  readAiTranslationCache,
  requestAiTranslation,
} from '../ai-translation';
import {
  ensureAiTranslationCacheLoaded,
  getAiTranslationCacheGeneration,
  recordAiTranslation,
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

  const generationRef = useRef(0);
  const queueRef = useRef<QueueItem[]>([]);
  const enqueuedRef = useRef(new Set<string>());
  const failedRef = useRef(new Set<string>());
  const fatalRef = useRef(false);
  const drainingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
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
    setTranslated(new Map());
    setPending(new Set());
  }, [aiRevision, enabled, source, videoId]);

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
          await ensureAiTranslationCacheLoaded(activeVideoId);
          if (stale() || activeVideoId !== videoIdRef.current) {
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

            const cacheKey = aiTranslationCacheKey({
              providerId: config.provider.id,
              modelId: config.model.id,
              effort: config.effort,
              text: item.text,
            });
            const cached = readAiTranslationCache(cacheKey);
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
              const cacheGeneration = getAiTranslationCacheGeneration();
              const outcome = await requestAiTranslation({
                provider: config.provider,
                model: config.model,
                effort: config.effort,
                apiKey: config.apiKey,
                sessionId: aiRef.current.sessionId,
                text: item.text,
                signal: controller.signal,
              });
              if (stale() || itemGeneration !== generationRef.current) {
                break;
              }
              if (outcome.translation === null) {
                failedRef.current.add(item.id);
                continue;
              }
              const translation = outcome.translation;
              recordAiTranslation(
                activeVideoId,
                outcome.cacheKey,
                translation,
                cacheGeneration,
              );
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
  }, []);

  useEffect(() => {
    if (!enabled || !videoId || segments.length === 0) {
      return;
    }
    if (
      resolvedSource !== 'on-device' &&
      resolvedSource !== 'ai'
    ) {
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

    const queue = orderSegmentTranslationQueue({
      segments,
      activeId,
      visibleIds,
      translated: new Set(translated.keys()),
      enqueued: enqueuedRef.current,
    }).filter((item) => !failedRef.current.has(item.id));

    for (const item of queue) {
      const cached =
        resolvedSource === 'on-device'
          ? readOnDeviceTranslation(item.text)
          : undefined;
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
    translated,
    videoId,
    visibleIds,
  ]);

  const youtubeTranslations = useMemo(() => {
    if (!enabled || resolvedSource !== 'youtube' || youtubeCues === null) {
      return null;
    }
    return segmentTranslationsFromCues(segments, youtubeCues);
  }, [enabled, resolvedSource, segments, youtubeCues]);

  return useMemo(() => {
    if (!enabled) {
      return EMPTY;
    }

    if (youtubeTranslations) {
      const translations = new Map(youtubeTranslations);
      if (activeId && activeTranslation) {
        translations.set(activeId, activeTranslation);
      }
      return { translations, pending: EMPTY.pending };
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
    translated,
    youtubeTranslations,
  ]);
}
