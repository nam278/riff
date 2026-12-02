/**
 * Riff translation orchestration (tickets #16–#17).
 *
 * Resolves the preferred source (`auto` uses on-device only when the model is
 * already available), translates the active riff with Chrome's on-device
 * Translator or YouTube's `tlang=vi` captions, and keeps the English drill
 * state untouched. Every async result is checked against a request id so a
 * late reply can never overwrite a newer riff/video/source.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import type { Segment, TranscriptResult } from '@/lib/messages';
import {
  YOUTUBE_TRANSLATION_LANG,
  createTranslatorClient,
  readTranslatorPort,
  resolveTranslationSource,
  shouldRetryYouTubeTranslation,
  translationForRange,
  translationStatusCopy,
  youtubeTranslationCacheKey,
  type ResolvedTranslationSource,
  type RiffTranslationStatus,
  type TranslationSource,
  type TranslatorClient,
  type TranslatorAvailability,
  type YouTubeTranslationFailure,
} from '@/lib/translation';

import { isRouteError, isTranscriptResult } from '../guards';
import { sendRouteMessage } from '../messaging';

type TranslationView = {
  status: RiffTranslationStatus;
  activeSource: ResolvedTranslationSource | null;
  translation: string | null;
  progress: number | null;
  failureReason: YouTubeTranslationFailure | null;
};

type YouTubeLoad =
  | { kind: 'success'; result: Extract<TranscriptResult, { ok: true }> }
  | { kind: 'failure'; reason: YouTubeTranslationFailure };

type UseRiffTranslationInput = {
  enabled: boolean;
  source: TranslationSource;
  text: string | null;
  range: { startMs: number; endMs: number } | null;
  videoId: string | null;
  tabId: number | null;
};

export type RiffTranslation = TranslationView & {
  /** The whole `tlang=vi` track, available once YouTube translation loads. */
  cues: Segment[] | null;
  label: string;
  hint: string | null;
  action: 'download' | 'retry' | null;
  retry: () => void;
  download: () => void;
};

const OFF: TranslationView = {
  status: 'off',
  activeSource: null,
  translation: null,
  progress: null,
  failureReason: null,
};

function normalizeText(text: string | null): string | null {
  const trimmed = text?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

function boundClient(): TranslatorClient | null {
  const port = readTranslatorPort(globalThis);
  return port ? createTranslatorClient(port) : null;
}

function clampProgress(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function makeTranslationKey(
  videoId: string | null,
  rangeStart: number | null,
  rangeEnd: number | null,
  source: TranslationSource,
  text: string | null,
): string | null {
  const normalized = normalizeText(text);
  if (
    !videoId ||
    rangeStart === null ||
    rangeEnd === null ||
    normalized === null
  ) {
    return null;
  }
  return `${videoId}|${rangeStart}|${rangeEnd}|${source}|${normalized}`;
}

export function useRiffTranslation(
  input: UseRiffTranslationInput,
): RiffTranslation {
  const { enabled, source, text, range, videoId, tabId } = input;
  const rangeStart = range?.startMs ?? null;
  const rangeEnd = range?.endMs ?? null;

  const clientRef = useRef<TranslatorClient | null | undefined>(undefined);
  if (clientRef.current === undefined) {
    clientRef.current = boundClient();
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
  const onDeviceCacheRef = useRef(new Map<string, string>());
  const youtubeCacheRef = useRef(
    new Map<string, Extract<TranscriptResult, { ok: true }>>(),
  );

  useEffect(() => {
    const request = ++requestRef.current;
    const isCurrent = () => requestRef.current === request;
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
    const currentKey =
      makeTranslationKey(videoId, rangeStart, rangeEnd, source, currentText) ??
      '';
    const local = clientRef.current;

    setView({
      status: 'checking',
      activeSource:
        source === 'youtube'
          ? 'youtube'
          : source === 'on-device'
            ? 'on-device'
            : null,
      translation: null,
      progress: null,
      failureReason: null,
    });

    const youtubeCacheKey = youtubeTranslationCacheKey(videoId);
    const loadYouTube = async (): Promise<YouTubeLoad | null> => {
      const cached = youtubeCacheRef.current.get(youtubeCacheKey);
      if (cached) {
        return { kind: 'success', result: cached };
      }

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await sendRouteMessage({
          type: 'FETCH_TRANSCRIPT',
          tabId: tabId ?? undefined,
          videoId,
          translateTo: YOUTUBE_TRANSLATION_LANG,
        });
        if (!isCurrent()) {
          return null;
        }
        if (response === null || isRouteError(response)) {
          return { kind: 'failure', reason: 'route-failed' };
        }
        if (!isTranscriptResult(response)) {
          return { kind: 'failure', reason: 'fetch-failed' };
        }
        if (response.ok) {
          // A content script from an older extension build ignores translateTo
          // and answers with English captions; never show those as Vietnamese.
          if (response.lang !== 'vi') {
            return { kind: 'failure', reason: 'fetch-failed' };
          }
          youtubeCacheRef.current.set(youtubeCacheKey, response);
          return { kind: 'success', result: response };
        }
        if (attempt === 0 && shouldRetryYouTubeTranslation(response.reason)) {
          continue;
        }
        return { kind: 'failure', reason: response.reason };
      }

      return { kind: 'failure', reason: 'fetch-failed' };
    };

    void (async () => {
      let activeSource: ResolvedTranslationSource;
      let availability: TranslatorAvailability | 'unsupported' | null = null;

      if (source === 'youtube') {
        activeSource = 'youtube';
      } else if (source === 'on-device') {
        activeSource = 'on-device';
      } else if (!local) {
        activeSource = 'youtube';
      } else {
        availability = await local.availability();
        if (!isCurrent()) {
          return;
        }
        activeSource = resolveTranslationSource('auto', availability);
      }

      if (!isCurrent()) {
        return;
      }

      if (activeSource === 'youtube') {
        if (source === 'auto') {
          setView((previous) => ({ ...previous, activeSource: 'youtube' }));
        }

        const outcome = await loadYouTube();
        if (!isCurrent() || outcome === null) {
          return;
        }
        if (outcome.kind === 'failure') {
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

        const translated = translationForRange(
          outcome.result.segments,
          rangeStart,
          rangeEnd,
        );
        // One fetch already carries every cue; the riff list reuses it.
        setYoutubeCues({ videoId, segments: outcome.result.segments });
        if (!translated) {
          setView({
            status: 'missing',
            activeSource: 'youtube',
            translation: null,
            progress: null,
            failureReason: 'missing',
          });
          return;
        }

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
        const cached = onDeviceCacheRef.current.get(currentText);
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
          onDeviceCacheRef.current.set(currentText, translated);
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

      const localAvailability =
        availability ?? (await local.availability());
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
  }, [
    enabled,
    source,
    text,
    rangeStart,
    rangeEnd,
    videoId,
    tabId,
    retryCount,
  ]);

  const download = useCallback(() => {
    const currentText = normalizeText(text);
    if (!enabled || currentText === null || source !== 'on-device') {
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
        onDeviceCacheRef.current.set(currentText, translated);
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
    setRetryCount((count) => count + 1);
  }, []);

  // A render that sees a new riff/source before the effect runs must not show
  // the previous translation next to the new English sentence.
  const currentKey = makeTranslationKey(
    videoId,
    rangeStart,
    rangeEnd,
    source,
    text,
  );
  const stale =
    translatedKeyRef.current !== null &&
    translatedKeyRef.current !== currentKey;
  const status = stale ? 'checking' : view.status;
  const activeSource = stale
    ? source === 'youtube'
      ? 'youtube'
      : source === 'on-device'
        ? 'on-device'
        : null
    : view.activeSource;
  const translation = stale ? null : view.translation;
  const progress = stale ? null : view.progress;
  const failureReason = stale ? null : view.failureReason;
  const copy = translationStatusCopy(
    status,
    activeSource,
    progress,
    failureReason,
  );

  return {
    status,
    activeSource,
    translation,
    progress,
    failureReason,
    cues: youtubeCues?.videoId === videoId ? youtubeCues.segments : null,
    ...copy,
    retry,
    download,
  };
}
