/**
 * Translation request lifecycle: source resolution, YouTube track loading,
 * on-device Translator download/progress, and stale-request rejection.
 *
 * `auto` starts with YouTube. With `preferAiOverOnDevice` it then tries AI
 * before YouTube's `tlang=vi` fallback and on-device:
 * native VI track → AI → YouTube tlang=vi → on-device.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  aiFailureKind,
  isAiAbortError,
  type AiFailureKind,
} from '@/lib/ai';
import type { Segment, TranscriptResult } from '@/lib/messages';
import {
  activeSourceFor,
  allowsOnDeviceFallback,
  primaryTranslationSource,
  readOnDeviceTranslation,
  sharedTranslatorClient,
  shouldRememberYouTubeFailure,
  translationForRange,
  writeOnDeviceTranslation,
  type TranslatorClient,
} from '@/lib/translation';

import {
  flushAiTranslationWrites,
  translateWithAiCache,
} from '../ai-translation-cache';
import {
  OFF,
  clampProgress,
  makeTranslationKey,
  normalizeText,
  type TranslationView,
  type UseRiffTranslationInput,
} from './translation-view';
import { loadYouTubeTranslation } from './youtube-translation';

export function useTranslationRequest(input: UseRiffTranslationInput) {
  const {
    enabled,
    source,
    text,
    context,
    range,
    videoId,
    tabId,
    ai,
    preferVietnameseCaptions,
    preferAiOverOnDevice,
  } = input;
  const rangeStart = range?.startMs ?? null;
  const rangeEnd = range?.endMs ?? null;

  const clientRef = useRef<TranslatorClient | null | undefined>(undefined);
  if (clientRef.current === undefined) {
    clientRef.current = sharedTranslatorClient();
  }

  const [view, setView] = useState<TranslationView>(OFF);
  const [retryCount, setRetryCount] = useState(0);
  const [youtubeCues, setYoutubeCues] = useState<{
    videoId: string;
    segments: Segment[];
    /** `true` = `tlang=vi`, `false` = existing VI track. */
    translated: boolean;
  } | null>(null);
  /**
   * v1.21: `tlang=vi` fetched after a native VI track had no cue for the
   * active riff. The list uses it for the native track's gaps.
   */
  const [youtubeFallbackCues, setYoutubeFallbackCues] = useState<{
    videoId: string;
    segments: Segment[];
  } | null>(null);
  /** Provenance of the cue used by the active riff. */
  const [youtubeTranslated, setYoutubeTranslated] = useState<boolean | null>(
    null,
  );
  /** AI failure that made `auto` continue to YouTube/on-device. */
  const [aiFallback, setAiFallback] = useState<AiFailureKind | null>(null);
  const requestRef = useRef(0);
  /** Hides the previous riff's translation for the frame before the effect runs. */
  const translatedKeyRef = useRef<string | null>(null);
  /** Drops cue sets that belong to another video/source/preference. */
  const youtubeCuesKeyRef = useRef<string | null>(null);
  const youtubeCacheRef = useRef(
    new Map<string, Extract<TranscriptResult, { ok: true }>>(),
  );
  /**
   * The video/source/preference key whose YouTube attempt failed in `auto`.
   * Reusing the memo keeps every riff from refetching a missing/blocked track
   * before the fallback. Retry or a key change clears it.
   */
  const youtubeFailureKeyRef = useRef<string | null>(null);
  /** One lazy `tlang` fetch per video/source/preference for native-track gaps. */
  const youtubeFallbackAttemptRef = useRef<string | null>(null);
  /** The key whose lazy fallback fetch is in flight; holds on-device rows. */
  const youtubeFallbackPendingKeyRef = useRef<string | null>(null);
  const [youtubeFallbackPending, setYoutubeFallbackPending] = useState(false);

  useEffect(() => {
    const request = ++requestRef.current;
    const isCurrent = () => requestRef.current === request;
    const controller = new AbortController();
    const currentText = normalizeText(text);

    if (
      !enabled ||
      currentText === null ||
      rangeStart === null ||
      rangeEnd === null ||
      !videoId
    ) {
      translatedKeyRef.current = null;
      setView(OFF);
      setAiFallback(null);
      return;
    }

    translatedKeyRef.current = null;
    setAiFallback(null);
    const cuesKey = `${videoId}|${source}|${preferVietnameseCaptions}|${preferAiOverOnDevice}`;
    if (youtubeCuesKeyRef.current !== cuesKey) {
      youtubeCuesKeyRef.current = cuesKey;
      youtubeFailureKeyRef.current = null;
      youtubeFallbackAttemptRef.current = null;
      youtubeFallbackPendingKeyRef.current = null;
      setYoutubeFallbackPending(false);
      setYoutubeCues(null);
      setYoutubeFallbackCues(null);
      setYoutubeTranslated(null);
    }
    const currentKey =
      makeTranslationKey(videoId, rangeStart, rangeEnd, source, currentText) ??
      '';
    const local = clientRef.current;
    const autoPreferAi = source === 'auto' && preferAiOverOnDevice;

    setView({
      status: 'checking',
      activeSource: activeSourceFor(source),
      translation: null,
      progress: null,
      failureReason: null,
    });

    void (async () => {
      const activeSource = primaryTranslationSource(source);

      if (!isCurrent()) {
        return;
      }

      let youtubeAttempted = false;
      let youtubeFirstWasNative = false;
      let youtubeFirstFailed = false;
      let youtubeFailureIsFinal = false;
      let youtubeFallbackCue: string | null = null;

      if (activeSource === 'youtube') {
        if (source === 'auto') {
          setView((previous) => ({ ...previous, activeSource: 'youtube' }));
        }

        // `auto` remembers a dead-track failure so every riff does not
        // refetch it before the fallback. A per-riff `missing` cue and
        // transient transport errors stay retryable on the next riff.
        const skipYouTube =
          source === 'auto' && youtubeFailureKeyRef.current === cuesKey;
        if (!skipYouTube) {
          youtubeAttempted = true;
          const outcome = await loadYouTubeTranslation({
            videoId,
            tabId,
            cache: youtubeCacheRef.current,
            isCurrent,
            preferNativeVi: preferVietnameseCaptions,
          });
          if (!isCurrent() || outcome === null) {
            return;
          }
          if (outcome.kind === 'failure') {
            youtubeFirstFailed = true;
            youtubeFailureIsFinal = shouldRememberYouTubeFailure(
              outcome.reason,
            );
            if (!allowsOnDeviceFallback(source)) {
              setView({
                status:
                  outcome.reason === 'not-translatable'
                    ? 'not-translatable'
                    : 'error',
                activeSource: 'youtube',
                translation: null,
                progress: null,
                failureReason: outcome.reason,
              });
              return;
            }
            if (youtubeFailureIsFinal) {
              youtubeFailureKeyRef.current = cuesKey;
            }
          } else {
            const result = outcome.result;
            // An older content script may omit `translated`; treat unknown as
            // YouTube auto-translation so AI is never skipped by accident.
            const provenance = result.translated !== false;
            youtubeFirstWasNative = !provenance;
            const translated = translationForRange(
              result.segments,
              rangeStart,
              rangeEnd,
            );
            // One fetch already carries every cue; the riff list reuses it.
            setYoutubeCues({
              videoId,
              segments: result.segments,
              translated: provenance,
            });
            setYoutubeTranslated(provenance);

            if (translated !== null) {
              if (!autoPreferAi || !provenance) {
                youtubeFailureKeyRef.current = null;
                translatedKeyRef.current = currentKey;
                setView({
                  status: 'ready',
                  activeSource: 'youtube',
                  translation: translated,
                  progress: null,
                  failureReason: null,
                });
                return;
              }
              // `tlang=vi` is only a fallback once AI cannot run.
              youtubeFallbackCue = translated;
            } else if (!autoPreferAi) {
              if (!allowsOnDeviceFallback(source)) {
                setView({
                  status: 'missing',
                  activeSource: 'youtube',
                  translation: null,
                  progress: null,
                  failureReason: 'missing',
                });
                return;
              }
            }
            // `auto` + AI preference: no native cue, or a tlang cue held for
            // the AI fallback. Continue to AI.
          }
        }
      }

      if (source === 'ai' || autoPreferAi) {
        if (autoPreferAi) {
          setView((previous) => ({ ...previous, activeSource: 'ai' }));
        }
        const config = await ai.getRequestConfig();
        if (!isCurrent()) {
          return;
        }
        if (config === null) {
          if (source === 'ai') {
            setView({
              status: 'error',
              activeSource: 'ai',
              translation: null,
              progress: null,
              failureReason: 'not-configured',
            });
            return;
          }
          setAiFallback('not-configured');
        } else {
          try {
            const translation = await translateWithAiCache({
              videoId,
              provider: config.provider,
              model: config.model,
              effort: config.effort,
              apiKey: config.apiKey,
              sessionId: ai.sessionId,
              text: currentText,
              context,
              signal: controller.signal,
              shouldRecord: isCurrent,
            });
            if (!isCurrent()) {
              return;
            }
            if (translation === null) {
              if (source === 'ai') {
                setView({
                  status: 'error',
                  activeSource: 'ai',
                  translation: null,
                  progress: null,
                  failureReason: 'empty',
                });
                return;
              }
              setAiFallback('empty');
            } else {
              // The page subtitle reads this same per-video document from the
              // background. Flush the active riff now instead of waiting for
              // the 1s row debounce, so the subtitle can hit the shared cache.
              void flushAiTranslationWrites();
              translatedKeyRef.current = currentKey;
              setView({
                status: 'ready',
                activeSource: 'ai',
                translation,
                progress: null,
                failureReason: null,
              });
              return;
            }
          } catch (error) {
            if (!isCurrent() || isAiAbortError(error)) {
              return;
            }
            if (source === 'ai') {
              setView({
                status: 'error',
                activeSource: 'ai',
                translation: null,
                progress: null,
                failureReason: aiFailureKind(error),
              });
              return;
            }
            setAiFallback(aiFailureKind(error));
          }
        }
      }

      if (autoPreferAi) {
        if (youtubeFallbackCue !== null) {
          translatedKeyRef.current = currentKey;
          setView({
            status: 'ready',
            activeSource: 'youtube',
            translation: youtubeFallbackCue,
            progress: null,
            failureReason: null,
          });
          return;
        }

        // The first YouTube answer was a native track without this cue (or
        // the track failed transiently). Ask specifically for `tlang=vi`
        // before dropping to on-device. A final memoized failure is not
        // retried, preserving v1.20's per-video memo.
        if (
          youtubeAttempted &&
          !youtubeFailureIsFinal &&
          (youtubeFirstWasNative || youtubeFirstFailed)
        ) {
          // The card is trying YouTube again after AI, not still on AI.
          setView((previous) => ({ ...previous, activeSource: 'youtube' }));
          const retry = await loadYouTubeTranslation({
            videoId,
            tabId,
            cache: youtubeCacheRef.current,
            isCurrent,
            preferNativeVi: false,
          });
          if (!isCurrent() || retry === null) {
            return;
          }
          if (retry.kind === 'success' && retry.result.translated !== false) {
            if (!youtubeFirstWasNative) {
              setYoutubeCues({
                videoId,
                segments: retry.result.segments,
                translated: true,
              });
            } else {
              // Keep the native map primary; this tlang map only fills the
              // native track's gaps in the riff list.
              setYoutubeFallbackCues({
                videoId,
                segments: retry.result.segments,
              });
            }
            setYoutubeTranslated(true);
            const translated = translationForRange(
              retry.result.segments,
              rangeStart,
              rangeEnd,
            );
            if (translated !== null) {
              youtubeFailureKeyRef.current = null;
              translatedKeyRef.current = currentKey;
              setView({
                status: 'ready',
                activeSource: 'youtube',
                translation: translated,
                progress: null,
                failureReason: null,
              });
              return;
            }
          }
        }
      }

      if (!local) {
        setView({
          status: 'unsupported',
          activeSource: 'on-device',
          translation: null,
          progress: null,
          failureReason: null,
        });
        return;
      }

      if (source === 'auto') {
        setView((previous) => ({ ...previous, activeSource: 'on-device' }));
      }

      const translateOnDevice = async (): Promise<void> => {
        const cached = readOnDeviceTranslation(currentText);
        if (cached !== undefined) {
          translatedKeyRef.current = currentKey;
          setView({
            status: 'ready',
            activeSource: 'on-device',
            translation: cached,
            progress: null,
            failureReason: null,
          });
          return;
        }

        try {
          const translated = await local.translate(currentText);
          if (!isCurrent()) {
            return;
          }
          writeOnDeviceTranslation(currentText, translated);
          translatedKeyRef.current = currentKey;
          setView({
            status: 'ready',
            activeSource: 'on-device',
            translation: translated,
            progress: null,
            failureReason: null,
          });
        } catch {
          if (!isCurrent()) {
            return;
          }
          setView({
            status: 'error',
            activeSource: 'on-device',
            translation: null,
            progress: null,
            failureReason: null,
          });
        }
      };

      const localAvailability = await local.availability();
      if (!isCurrent()) {
        return;
      }
      if (localAvailability === 'unavailable') {
        setView({
          status: 'unavailable',
          activeSource: 'on-device',
          translation: null,
          progress: null,
          failureReason: null,
        });
        return;
      }
      if (localAvailability === 'downloading') {
        // Chrome is already downloading the pair; join the download so the
        // card can show progress and translate as soon as it finishes.
        setView({
          status: 'downloading',
          activeSource: 'on-device',
          translation: null,
          progress: null,
          failureReason: null,
        });
        try {
          await local.ensure((loaded) => {
            if (!isCurrent()) {
              return;
            }
            setView((previous) =>
              previous.status === 'downloading'
                ? { ...previous, progress: clampProgress(loaded) }
                : previous,
            );
          });
        } catch {
          if (!isCurrent()) {
            return;
          }
          setView({
            status: 'error',
            activeSource: 'on-device',
            translation: null,
            progress: null,
            failureReason: null,
          });
          return;
        }
        if (!isCurrent()) {
          return;
        }
        await translateOnDevice();
        return;
      }
      if (localAvailability !== 'available') {
        setView({
          status: 'downloadable',
          activeSource: 'on-device',
          translation: null,
          progress: null,
          failureReason: null,
        });
        return;
      }

      await translateOnDevice();
    })();

    return () => {
      controller.abort();
    };
  }, [
    enabled,
    source,
    text,
    context,
    rangeStart,
    rangeEnd,
    videoId,
    tabId,
    retryCount,
    ai,
    preferVietnameseCaptions,
    preferAiOverOnDevice,
  ]);

  const download = useCallback(() => {
    const currentText = normalizeText(text);
    if (
      !enabled ||
      currentText === null ||
      (source !== 'on-device' && !allowsOnDeviceFallback(source))
    ) {
      return;
    }
    const client = clientRef.current;
    if (!client) {
      setView({
        status: 'unsupported',
        activeSource: 'on-device',
        translation: null,
        progress: null,
        failureReason: null,
      });
      return;
    }

    const request = ++requestRef.current;
    const currentKey =
      makeTranslationKey(videoId, rangeStart, rangeEnd, source, currentText) ??
      '';
    setView({
      status: 'downloading',
      activeSource: 'on-device',
      translation: null,
      progress: 0,
      failureReason: null,
    });

    void (async () => {
      try {
        // Creating the translator inside the click task keeps user activation
        // when Chrome needs it to start the model download.
        await client.ensure((loaded) => {
          if (requestRef.current !== request) {
            return;
          }
          setView((previous) =>
            previous.status === 'downloading'
              ? { ...previous, progress: clampProgress(loaded) }
              : previous,
          );
        });
        if (requestRef.current !== request) {
          return;
        }

        const translated = await client.translate(currentText);
        if (requestRef.current !== request) {
          return;
        }
        writeOnDeviceTranslation(currentText, translated);
        translatedKeyRef.current = currentKey;
        setView({
          status: 'ready',
          activeSource: 'on-device',
          translation: translated,
          progress: null,
          failureReason: null,
        });
      } catch {
        if (requestRef.current !== request) {
          return;
        }
        setView({
          status: 'error',
          activeSource: 'on-device',
          translation: null,
          progress: null,
          failureReason: null,
        });
      }
    })();
  }, [enabled, source, text, videoId, rangeStart, rangeEnd]);

  const retry = useCallback(() => {
    youtubeFailureKeyRef.current = null;
    youtubeFallbackAttemptRef.current = null;
    setRetryCount((count) => count + 1);
  }, []);

  /**
   * v1.21: the active riff may be covered by a native VI track while other
   * list rows are not. Fetch the `tlang=vi` map lazily the first time the list
   * needs it, without disturbing the active card's state. Returns `null` when
   * there is nothing to start (already tried, or not applicable), so the
   * caller only holds on-device rows for a fetch that is really running.
   */
  const ensureYoutubeFallback = useCallback((): Promise<void> | null => {
    if (
      !enabled ||
      !videoId ||
      source !== 'auto' ||
      !preferAiOverOnDevice ||
      youtubeCues?.translated !== false ||
      youtubeFallbackCues !== null
    ) {
      return null;
    }
    const cuesKey = `${videoId}|${source}|${preferVietnameseCaptions}|${preferAiOverOnDevice}`;
    if (
      youtubeCuesKeyRef.current !== cuesKey ||
      youtubeFallbackAttemptRef.current === cuesKey
    ) {
      return null;
    }
    youtubeFallbackAttemptRef.current = cuesKey;
    youtubeFallbackPendingKeyRef.current = cuesKey;
    setYoutubeFallbackPending(true);
    return (async () => {
      try {
        const outcome = await loadYouTubeTranslation({
          videoId,
          tabId,
          cache: youtubeCacheRef.current,
          isCurrent: () => youtubeCuesKeyRef.current === cuesKey,
          preferNativeVi: false,
        });
        if (youtubeCuesKeyRef.current !== cuesKey) {
          return;
        }
        if (outcome?.kind === 'success' && outcome.result.translated !== false) {
          setYoutubeFallbackCues({ videoId, segments: outcome.result.segments });
        }
      } catch {
        // Best-effort gap fill; the list moves on to on-device.
      } finally {
        if (youtubeFallbackPendingKeyRef.current === cuesKey) {
          youtubeFallbackPendingKeyRef.current = null;
          setYoutubeFallbackPending(false);
        }
      }
    })();
  }, [
    enabled,
    preferAiOverOnDevice,
    preferVietnameseCaptions,
    source,
    tabId,
    videoId,
    youtubeCues,
    youtubeFallbackCues,
  ]);

  return {
    view,
    translatedKeyRef,
    youtubeCues,
    youtubeFallbackCues,
    youtubeFallbackPending,
    youtubeTranslated,
    aiFallback,
    retry,
    download,
    ensureYoutubeFallback,
  };
}
