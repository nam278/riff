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
  complete,
  isAiAbortError,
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
  type TranslationSource,
  type TranslatorClient,
} from '@/lib/translation';

import {
  aiTranslationCacheKey,
  buildAiTranslationMessages,
  normalizeAiTranslation,
  readAiTranslationCache,
  writeAiTranslationCache,
} from '../ai-translation';

type UseSegmentTranslationsInput = {
  enabled: boolean;
  source: TranslationSource;
  /** What the active card actually resolved: on-device, YouTube or AI. */
  resolvedSource: ResolvedTranslationSource | null;
  activeStatus: RiffTranslationStatus;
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

  const [translated, setTranslated] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const generationRef = useRef(0);
  const queueRef = useRef<QueueItem[]>([]);
  const enqueuedRef = useRef(new Set<string>());
  const failedRef = useRef(new Set<string>());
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
    abortRef.current?.abort();
    abortRef.current = null;
    setTranslated(new Map());
    setPending(new Set());
  }, [aiRevision, enabled, source, videoId]);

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
      try {
        if (resolvedSourceRef.current === 'ai') {
          const config = await aiRef.current.getRequestConfig();
          if (!config) {
            queueRef.current = [];
            enqueuedRef.current.clear();
            return;
          }

          const controller = new AbortController();
          abortRef.current = controller;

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
              const completion = await complete(config.provider, {
                apiKey: config.apiKey,
                model: config.model,
                effort: config.effort,
                messages: buildAiTranslationMessages(item.text),
                sessionId: aiRef.current.sessionId,
                signal: controller.signal,
              });
              if (generation !== generationRef.current) {
                break;
              }
              const text = normalizeAiTranslation(completion.text);
              if (text.length === 0) {
                failedRef.current.add(item.id);
                continue;
              }
              writeAiTranslationCache(cacheKey, text);
              setTranslated((previous) => {
                const next = new Map(previous);
                next.set(item.id, text);
                return next;
              });
            } catch (error) {
              if (
                generation !== generationRef.current ||
                isAiAbortError(error)
              ) {
                break;
              }
              failedRef.current.add(item.id);
              if (AI_FATAL.has(aiFailureKind(error))) {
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
        abortRef.current = null;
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
    // The active card goes first; wait for its result (or its error) before
    // spending more requests on the surrounding rows.
    if (
      resolvedSource === 'ai' &&
      activeId !== null &&
      activeStatus !== 'ready'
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
