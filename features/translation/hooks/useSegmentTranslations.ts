/**
 * Lazy per-segment translations for the riff list (issue #22).
 *
 * YouTube cues come from the active card's single `tlang=vi` fetch, so every
 * riff can show Vietnamese without scrolling. On-device translations are queued
 * for the rows currently in view (the active riff stays the card's job), one at
 * a time, and cached for the panel session so scrolling back never re-translates.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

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

type UseSegmentTranslationsInput = {
  enabled: boolean;
  source: TranslationSource;
  /** What the active card actually resolved: on-device, YouTube or pending. */
  resolvedSource: ResolvedTranslationSource | null;
  activeStatus: RiffTranslationStatus;
  videoId: string | null;
  segments: Segment[];
  activeId: string | null;
  visibleIds: readonly string[];
  youtubeCues: Segment[] | null;
  /** The active riff's translation from the card; reused for its list row. */
  activeTranslation: string | null;
};

export type SegmentTranslations = {
  translations: ReadonlyMap<string, string>;
  pending: ReadonlySet<string>;
};

const EMPTY: SegmentTranslations = {
  translations: new Map(),
  pending: new Set(),
};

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
  } = input;

  const clientRef = useRef<TranslatorClient | null | undefined>(undefined);
  if (clientRef.current === undefined) {
    clientRef.current = sharedTranslatorClient();
  }

  const [translated, setTranslated] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const generationRef = useRef(0);
  const queueRef = useRef<QueueItem[]>([]);
  const enqueuedRef = useRef(new Set<string>());
  const drainingRef = useRef(false);

  // A new video/toggle/source invalidates rows still waiting in the queue.
  // Completed translations stay in the shared on-device cache.
  useEffect(() => {
    generationRef.current += 1;
    queueRef.current = [];
    enqueuedRef.current.clear();
    setTranslated(new Map());
    setPending(new Set());
  }, [enabled, source, videoId]);

  // The active card translates its riff with the shared client; seed that
  // result into the list so switching riffs never re-translates the old one.
  useEffect(() => {
    if (
      !enabled ||
      resolvedSource !== 'on-device' ||
      !videoId ||
      !activeId ||
      activeTranslation === null
    ) {
      return;
    }
    const segment = segments.find((item) => item.id === activeId);
    if (!segment) {
      return;
    }
    writeOnDeviceTranslation(segment.text, activeTranslation);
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
    const client = clientRef.current;
    if (!client) {
      return;
    }

    drainingRef.current = true;
    void (async () => {
      try {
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
        drainingRef.current = false;
        if (queueRef.current.length > 0) {
          drain();
        }
      }
    })();
  }, []);

  useEffect(() => {
    if (
      !enabled ||
      !videoId ||
      resolvedSource !== 'on-device' ||
      segments.length === 0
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
    });

    for (const item of queue) {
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
