/**
 * Translation request lifecycle: source resolution, YouTube track loading,
 * on-device Translator download/progress, and stale-request rejection.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { aiFailureKind, isAiAbortError } from '@/lib/ai';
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
  } | null>(null);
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
   * before the on-device fallback. Retry or a key change clears it.
   */
  const youtubeFailureKeyRef = useRef<string | null>(null);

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
      return;
    }

    translatedKeyRef.current = null;
    const cuesKey = `${videoId}|${source}|${preferVietnameseCaptions}`;
    if (youtubeCuesKeyRef.current !== cuesKey) {
      youtubeCuesKeyRef.current = cuesKey;
      youtubeFailureKeyRef.current = null;
      setYoutubeCues(null);
    }
    const currentKey =
      makeTranslationKey(videoId, rangeStart, rangeEnd, source, currentText) ??
      '';
    const local = clientRef.current;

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

      if (activeSource === 'youtube') {
        if (source === 'auto') {
          setView((previous) => ({ ...previous, activeSource: 'youtube' }));
        }

        // `auto` remembers a dead-track failure so every riff does not
        // refetch it before the on-device fallback. A per-riff `missing` cue
        // and transient transport errors stay retryable on the next riff.
        if (youtubeFailureKeyRef.current !== cuesKey) {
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
            if (shouldRememberYouTubeFailure(outcome.reason)) {
              youtubeFailureKeyRef.current = cuesKey;
            }
          } else {
            const translated = translationForRange(
              outcome.result.segments,
              rangeStart,
              rangeEnd,
            );
            // One fetch already carries every cue; the riff list reuses it.
            setYoutubeCues({ videoId, segments: outcome.result.segments });
            if (translated) {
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
        }
        // `auto` only: fall through to the on-device fallback.
      }

      if (activeSource === 'ai') {
        const config = await ai.getRequestConfig();
        if (!isCurrent()) {
          return;
        }
        if (config === null) {
          setView({
            status: 'error',
            activeSource: 'ai',
            translation: null,
            progress: null,
            failureReason: 'not-configured',
          });
          return;
        }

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
            setView({
              status: 'error',
              activeSource: 'ai',
              translation: null,
              progress: null,
              failureReason: 'empty',
            });
            return;
          }
          // The page subtitle reads this same per-video document from the
          // background. Flush the active riff now instead of waiting for the
          // 1s row debounce, so the subtitle can hit the shared cache.
          void flushAiTranslationWrites();
          translatedKeyRef.current = currentKey;
          setView({
            status: 'ready',
            activeSource: 'ai',
            translation,
            progress: null,
            failureReason: null,
          });
        } catch (error) {
          if (!isCurrent() || isAiAbortError(error)) {
            return;
          }
          setView({
            status: 'error',
            activeSource: 'ai',
            translation: null,
            progress: null,
            failureReason: aiFailureKind(error),
          });
        }
        return;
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
    setRetryCount((count) => count + 1);
  }, []);

  return {
    view,
    translatedKeyRef,
    youtubeCues,
    retry,
    download,
  };
}
