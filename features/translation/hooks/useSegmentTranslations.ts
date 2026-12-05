/**
 * Lazy per-segment translations for the riff list (issue #22).
 *
 * YouTube's VI track covers every riff it maps. With `preferAiOverOnDevice`,
 * an existing VI track stays primary, AI fills the rows the track cannot cover,
 * and `tlang=vi`/on-device are fallbacks. Explicit on-device and AI sources keep
 * their own queues. Rows currently in view are queued one at a time and cached
 * for the panel session.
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
  listNeedsTlangForNativeGaps,
  listUsesYoutubeCues,
  listUsesYouTubeFallback,
  mergeListTranslations,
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
  /** v1.21: `auto` uses AI before `tlang=vi` and on-device. */
  preferAiOverOnDevice: boolean;
  /** v1.21: wait for the native VI check before warming AI rows. */
  preferVietnameseCaptions: boolean;
  /** What the active card actually resolved: on-device, YouTube or AI. */
  resolvedSource: ResolvedTranslationSource | null;
  activeStatus: RiffTranslationStatus;
  /** Why the active card failed; fatal AI failures also stop row requests. */
  activeFailure: TranslationFailure | null;
  /** AI failure that made `auto` fall through to the next source. */
  activeAiFallback: AiFailureKind | null;
  videoId: string | null;
  segments: Segment[];
  activeId: string | null;
  visibleIds: readonly string[];
  youtubeCues: Segment[] | null;
  /** v1.21: `tlang=vi` map for the gaps of a native VI track. */
  youtubeFallbackCues: Segment[] | null;
  /** Provenance of `youtubeCues`: `true` = tlang, `false` = native VI. */
  youtubeCuesTranslated: boolean | null;
  /** The active riff's translation from the card; reused for its list row. */
  activeTranslation: string | null;
  /** v1.21: lazily fetch `tlang=vi` when native-track gaps need it. */
  ensureYoutubeFallback: () => Promise<void> | null;
  /** The lazy `tlang=vi` fetch is in flight; hold on-device rows. */
  youtubeFallbackPending: boolean;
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

type DrainMode = 'ai' | 'ai-then-on-device' | 'on-device';

export function useSegmentTranslations(
  input: UseSegmentTranslationsInput,
): SegmentTranslations {
  const {
    enabled,
    source,
    preferAiOverOnDevice,
    preferVietnameseCaptions,
    resolvedSource,
    activeStatus,
    activeFailure,
    activeAiFallback,
    videoId,
    segments,
    activeId,
    visibleIds,
    youtubeCues,
    youtubeFallbackCues,
    youtubeCuesTranslated,
    activeTranslation,
    ensureYoutubeFallback,
    youtubeFallbackPending,
    ai,
  } = input;

  const clientRef = useRef<TranslatorClient | null | undefined>(undefined);
  if (clientRef.current === undefined) {
    clientRef.current = sharedTranslatorClient();
  }
  const aiRef = useRef(ai);
  aiRef.current = ai;
  const videoIdRef = useRef(videoId);
  videoIdRef.current = videoId;
  const rowsUseAiRef = useRef(false);
  const drainModeRef = useRef<DrainMode>('on-device');
  const sourceRef = useRef(source);
  sourceRef.current = source;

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
  /** `auto` only: a fatal AI answer disables AI rows, not on-device fallback. */
  const [aiRowsDisabled, setAiRowsDisabled] = useState(false);
  /** Same-commit gate while the lazy tlang request starts. */
  const fallbackFetchingRef = useRef(false);
  const drainingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  /** AI rows requested by the current prefetch batch (in flight only). */
  const prefetchedRef = useRef(new Set<string>());
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const prefetchIdsRef = useRef<readonly string[]>([]);
  /** `${generation}:${activeId}` so one batch runs per active riff. */
  const prefetchAttemptRef = useRef<string | null>(null);

  const autoPreferAi = source === 'auto' && preferAiOverOnDevice;
  /**
   * The active card is still resolving whether the video has a native VI
   * track. Starting AI rows now could spend tokens on sentences the native
   * track will win a moment later.
   */
  const nativeCheckPending =
    autoPreferAi &&
    preferVietnameseCaptions &&
    youtubeCuesTranslated === null &&
    resolvedSource !== 'ai' &&
    resolvedSource !== 'on-device' &&
    (activeStatus === 'checking' || activeStatus === 'off');
  /** AI already failed for the active riff; rows stop retrying it this time. */
  const aiFellBack = autoPreferAi && activeAiFallback !== null;
  /**
   * A tlang map is only primary after AI failed for the active riff or the
   * row queue. Before that it stays invisible so AI keeps the precedence the
   * learner asked for.
   */
  const tlangPrimary =
    (aiFellBack || aiRowsDisabled) &&
    youtubeCues !== null &&
    youtubeCuesTranslated !== false;
  /** The native track had a gap and the `tlang` retry filled it. */
  const tlangFallbackActive =
    (aiFellBack || aiRowsDisabled) && youtubeFallbackCues !== null;
  /**
   * The active card is still resolving YouTube. Starting on-device rows now
   * would let Chrome's translation beat a `tlang=vi` map that is about to
   * land. After AI fails, the card may be retrying `tlang=vi` for a native
   * track's gap, so hold on-device until that retry settles too.
   */
  const youtubeUnsettled =
    autoPreferAi &&
    activeStatus === 'checking' &&
    (youtubeCuesTranslated === null || aiFellBack);
  const rowsUseAi =
    source === 'ai' ||
    (autoPreferAi && !nativeCheckPending && !aiFellBack && !aiRowsDisabled);

  rowsUseAiRef.current = rowsUseAi;
  drainModeRef.current =
    rowsUseAi && source === 'auto'
      ? 'ai-then-on-device'
      : rowsUseAi
        ? 'ai'
        : 'on-device';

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
  const aiRevision =
    source === 'ai' || autoPreferAi ? ai.revision : 0;

  // A new video/toggle/source/AI config invalidates rows still waiting. The
  // shared session cache is keyed by config + text, so completed rows survive.
  useEffect(() => {
    generationRef.current += 1;
    queueRef.current = [];
    enqueuedRef.current.clear();
    failedRef.current.clear();
    fatalRef.current = false;
    setAiRowsDisabled(false);
    abortRef.current?.abort();
    abortRef.current = null;
    clearPrefetchBatch();
    prefetchedRef.current.clear();
    prefetchAttemptRef.current = null;
    setTranslated(new Map());
    setPending(new Set());
  }, [
    aiRevision,
    clearPrefetchBatch,
    enabled,
    preferAiOverOnDevice,
    preferVietnameseCaptions,
    source,
    videoId,
  ]);

  // Unmount must not leave a prefetch batch running for a closed panel. The
  // attempt marker resets too so StrictMode's remount starts a fresh batch.
  useEffect(
    () => () => {
      clearPrefetchBatch();
      prefetchAttemptRef.current = null;
    },
    [clearPrefetchBatch],
  );

  // A successful active AI retry means the provider is reachable again; let
  // the rows retry instead of staying English until the next config change. A
  // native YouTube or on-device result says nothing about the failed AI rows.
  const previousActiveStatusRef = useRef(activeStatus);
  useEffect(() => {
    if (previousActiveStatusRef.current !== 'ready' && activeStatus === 'ready') {
      fatalRef.current = false;
      failedRef.current.clear();
      if (resolvedSource === 'ai') {
        setAiRowsDisabled(false);
      }
    }
    previousActiveStatusRef.current = activeStatus;
  }, [activeStatus, resolvedSource]);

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

      const setItemPending = (id: string, active: boolean) => {
        setPending((previous) => {
          if (active === previous.has(id)) {
            return previous;
          }
          const next = new Set(previous);
          if (active) {
            next.add(id);
          } else {
            next.delete(id);
          }
          return next;
        });
      };

      const runOnDevice = async (): Promise<void> => {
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

        const runGeneration = generationRef.current;
        while (true) {
          const item = queueRef.current.shift();
          if (!item) {
            break;
          }
          enqueuedRef.current.delete(item.id);
          if (runGeneration !== generationRef.current) {
            break;
          }
          // Rows moved back to AI while this queue was waiting; let the next
          // drain handle them instead of translating twice.
          if (rowsUseAiRef.current) {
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

          setItemPending(item.id, true);
          try {
            const text = await client.translate(item.text);
            if (runGeneration !== generationRef.current) {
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
            setItemPending(item.id, false);
          }
        }
      };

      try {
        const generation = generationRef.current;
        const mode = drainModeRef.current;

        if (mode === 'on-device') {
          await runOnDevice();
          return;
        }

        if (fatalRef.current) {
          return;
        }

        const config = await aiRef.current.getRequestConfig();
        if (generation !== generationRef.current) {
          return;
        }
        if (!config) {
          queueRef.current = [];
          enqueuedRef.current.clear();
          if (mode === 'ai-then-on-device') {
            // Re-plan on the next render: a `tlang=vi` map may already be
            // loaded and must beat on-device. Without one, the queue effect
            // enqueues the visible rows for on-device.
            setAiRowsDisabled(true);
          }
          return;
        }

        controller = new AbortController();
        // Register before the first request: switching source, disabling
        // translation or deleting the key must abort this drain even while a
        // catalog request is still pending.
        abortRef.current = controller;
        const stale = () =>
          controller?.signal.aborted === true ||
          generation !== generationRef.current ||
          !rowsUseAiRef.current;

        const activeVideoId = videoIdRef.current;
        if (activeVideoId === null || stale()) {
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

          setItemPending(item.id, true);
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
            if (translation !== null) {
              setTranslated((previous) => {
                const next = new Map(previous);
                next.set(item.id, translation);
                return next;
              });
              continue;
            }
            if (mode === 'ai') {
              failedRef.current.add(item.id);
              continue;
            }
            // `auto`: one empty answer disables AI for this generation. Drop
            // the queue so the next render can prefer a `tlang=vi` map before
            // falling back to on-device.
            setAiRowsDisabled(true);
            queueRef.current = [];
            enqueuedRef.current.clear();
            return;
          } catch (error) {
            if (
              stale() ||
              itemGeneration !== generationRef.current ||
              isAiAbortError(error)
            ) {
              break;
            }
            if (mode === 'ai') {
              failedRef.current.add(item.id);
              if (AI_FATAL.has(aiFailureKind(error))) {
                fatalRef.current = true;
                queueRef.current = [];
                enqueuedRef.current.clear();
                clearPrefetchBatch();
                break;
              }
              continue;
            }
            // `auto`: AI is not usable for the rest of this generation. Drop
            // the queue so the next render can prefer a `tlang=vi` map before
            // falling back to on-device.
            setAiRowsDisabled(true);
            queueRef.current = [];
            enqueuedRef.current.clear();
            return;
          } finally {
            setItemPending(item.id, false);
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

  // The YouTube cue maps are the list's source only when the plan says so:
  // native VI always, tlang only after AI failed. An explicit YouTube source
  // keeps its no-fallback list behavior. A native track's gaps may use the
  // secondary tlang map fetched by the active card.
  const youtubeListCues =
    enabled &&
    listUsesYoutubeCues(source, resolvedSource, youtubeCues !== null, {
      preferAiOverOnDevice,
      youtubeTranslated: youtubeCuesTranslated,
      tlangPrimary,
    })
      ? youtubeCues
      : null;
  const youtubeFallbackListCues =
    enabled &&
    listUsesYouTubeFallback(source, youtubeFallbackCues !== null, {
      preferAiOverOnDevice,
      tlangActive: aiFellBack || aiRowsDisabled,
    })
      ? youtubeFallbackCues
      : null;
  const youtubeTranslations = useMemo(() => {
    if (youtubeListCues === null) {
      return null;
    }
    return segmentTranslationsFromCues(segments, youtubeListCues);
  }, [segments, youtubeListCues]);
  const youtubeFallbackTranslations = useMemo(() => {
    if (youtubeFallbackListCues === null) {
      return null;
    }
    return segmentTranslationsFromCues(segments, youtubeFallbackListCues);
  }, [segments, youtubeFallbackListCues]);
  /** Active coverage from either map, used to keep rows off the queue. */
  const youtubeCoveredTranslations = useMemo(() => {
    if (youtubeTranslations === null) {
      return youtubeFallbackTranslations;
    }
    if (youtubeFallbackTranslations === null) {
      return youtubeTranslations;
    }
    const merged = new Map(youtubeTranslations);
    for (const [id, text] of youtubeFallbackTranslations) {
      if (!merged.has(id)) {
        merged.set(id, text);
      }
    }
    return merged;
  }, [youtubeFallbackTranslations, youtubeTranslations]);

  /**
   * v1.21: the active riff may be native-covered while other visible rows are
   * gaps. When AI cannot run for those gaps, fetch the `tlang=vi` map once and
   * hold on-device until it settles.
   */
  const hasVisibleNativeGap =
    enabled &&
    listNeedsTlangForNativeGaps({
      source,
      preferAiOverOnDevice,
      nativeTrack:
        youtubeCuesTranslated === null ? null : youtubeCuesTranslated === false,
      fallbackLoaded: youtubeFallbackCues !== null,
      aiRowsDisabled,
      activeAiFellBack: aiFellBack,
      hasUncoveredVisibleRow:
        youtubeTranslations !== null &&
        visibleIds.some((id) => !youtubeTranslations.has(id)),
    });
  useEffect(() => {
    if (!hasVisibleNativeGap || youtubeFallbackPending) {
      return;
    }
    const running = ensureYoutubeFallback();
    if (running === null) {
      return;
    }
    fallbackFetchingRef.current = true;
    void running.finally(() => {
      fallbackFetchingRef.current = false;
    });
  }, [ensureYoutubeFallback, hasVisibleNativeGap, youtubeFallbackPending]);

  useEffect(() => {
    if (!enabled || !videoId || segments.length === 0) {
      return;
    }
    const aiRows = rowsUseAi;
    const onDeviceRows =
      !fallbackFetchingRef.current &&
      !youtubeFallbackPending &&
      !youtubeUnsettled &&
      (resolvedSource === 'on-device' ||
        tlangPrimary ||
        tlangFallbackActive ||
        aiRowsDisabled ||
        (source === 'auto' &&
          !autoPreferAi &&
          youtubeCoveredTranslations !== null) ||
        (aiFellBack && !tlangPrimary));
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
    if ((fatalRef.current && !autoPreferAi) || activeFatal) {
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
      youtubeCoveredTranslations !== null
        ? new Set(youtubeCoveredTranslations.keys())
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
      const cached = rowsUseAi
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
    aiRowsDisabled,
    autoPreferAi,
    aiFellBack,
    drain,
    enabled,
    resolvedSource,
    rowsUseAi,
    segments,
    source,
    tlangFallbackActive,
    tlangPrimary,
    translated,
    videoId,
    visibleIds,
    youtubeCoveredTranslations,
    youtubeFallbackPending,
    youtubeUnsettled,
  ]);

  // After the active riff settles, warm the next three AI rows in one batch,
  // even when they are below the viewport. Visible rows belong to the queue
  // above; a failed batch falls back per sentence and still stops on a fatal
  // provider failure.
  useEffect(() => {
    if (!enabled || !videoId || !activeId || !rowsUseAi) {
      clearPrefetchBatch();
      return;
    }
    if (resolvedSource === 'ai' && activeStatus === 'checking') {
      return;
    }
    const activeFatal =
      activeAiFallback !== null && AI_FATAL.has(activeAiFallback);
    if ((fatalRef.current && !autoPreferAi) || activeFatal) {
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
      ...(youtubeCoveredTranslations !== null
        ? youtubeCoveredTranslations.keys()
        : []),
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
      !rowsUseAiRef.current ||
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
          // Explicit AI stops all rows. `auto` keeps the queue and falls back
          // to tlang/on-device instead of leaving the list English.
          if (autoPreferAi) {
            setAiRowsDisabled(true);
          } else {
            fatalRef.current = true;
            queueRef.current = [];
            enqueuedRef.current.clear();
          }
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
    activeId,
    activeAiFallback,
    activeStatus,
    autoPreferAi,
    clearPrefetchBatch,
    enabled,
    resolvedSource,
    rowsUseAi,
    segments,
    videoId,
    visibleIds,
    youtubeCoveredTranslations,
  ]);

  return useMemo(() => {
    if (!enabled) {
      return EMPTY;
    }

    const hasYoutubeMaps =
      youtubeTranslations !== null || youtubeFallbackTranslations !== null;
    if (hasYoutubeMaps) {
      const translations = mergeListTranslations({
        source,
        preferAiOverOnDevice: autoPreferAi,
        rows: translated,
        primary: youtubeTranslations,
        primaryIsNative: youtubeCuesTranslated === false,
        fallback: youtubeFallbackTranslations,
      });
      if (activeId && activeTranslation) {
        translations.set(activeId, activeTranslation);
      }
      let pendingView: ReadonlySet<string> = pending;
      if (source !== 'auto') {
        // Explicit YouTube keeps its old render path: no cue-pending row.
        pendingView = EMPTY.pending;
      } else if (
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
    autoPreferAi,
    enabled,
    pending,
    source,
    translated,
    youtubeCuesTranslated,
    youtubeFallbackTranslations,
    youtubeTranslations,
  ]);
}
