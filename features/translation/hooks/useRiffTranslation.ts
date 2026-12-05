/**
 * Riff translation orchestration (tickets #16–#17).
 *
 * Resolves the preferred source (`auto` tries YouTube first and falls back to
 * on-device only when YouTube fails or has no cue), translates the active riff
 * with Chrome's on-device Translator or YouTube's `tlang=vi` captions, and
 * keeps the English drill state untouched. Every async result is checked
 * against a request id so a late reply can never overwrite a newer
 * riff/video/source.
 */

import { isAiFailureKind } from '@/lib/ai';
import {
  activeSourceFor,
  translationStatusCopy,
  youtubeProvenanceHint,
} from '@/lib/translation';

import {
  aiAutoFallbackHint,
  aiTranslationFailureCopy,
} from '../ai-translation';
import {
  makeTranslationKey,
  type RiffTranslation,
  type UseRiffTranslationInput,
} from './translation-view';
import { useTranslationRequest } from './use-translation-request';

export type { RiffTranslation } from './translation-view';

export function useRiffTranslation(
  input: UseRiffTranslationInput,
): RiffTranslation {
  const { range, source, text, videoId, ai: aiConfig } = input;
  const rangeStart = range?.startMs ?? null;
  const rangeEnd = range?.endMs ?? null;
  const {
    view,
    translatedKeyRef,
    youtubeCues,
    youtubeFallbackCues,
    youtubeFallbackPending: rawYoutubeFallbackPending,
    youtubeTranslated: rawYoutubeTranslated,
    aiFallback: rawAiFallback,
    retry,
    download,
    ensureYoutubeFallback,
  } = useTranslationRequest(input);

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
  const activeSource = stale ? activeSourceFor(source) : view.activeSource;
  const translation = stale ? null : view.translation;
  const progress = stale ? null : view.progress;
  const failureReason = stale ? null : view.failureReason;
  const aiHint =
    activeSource === 'ai' && isAiFailureKind(failureReason)
      ? aiTranslationFailureCopy(failureReason, aiConfig.providerLabel)
      : null;
  const copy = translationStatusCopy(status, activeSource, {
    progress,
    failureReason,
    aiHint,
    aiLabel: aiConfig.providerLabel,
  });
  const youtubeTranslated = stale ? null : rawYoutubeTranslated;
  const aiFallback = stale ? null : rawAiFallback;
  const youtubeFallbackPending = stale ? false : rawYoutubeFallbackPending;

  let hint = copy.hint;
  const fallbackVisible =
    aiFallback !== null &&
    (status === 'ready' ||
      status === 'checking' ||
      status === 'downloading' ||
      status === 'downloadable');
  if (fallbackVisible) {
    if (activeSource === 'on-device') {
      hint = aiAutoFallbackHint(
        aiFallback,
        aiConfig.providerLabel,
        'on-device',
      );
    } else if (activeSource === 'youtube') {
      const provenance =
        youtubeTranslated === null
          ? ''
          : ` ${youtubeProvenanceHint(youtubeTranslated)}`;
      hint = `${aiAutoFallbackHint(
        aiFallback,
        aiConfig.providerLabel,
        'youtube',
      )}${provenance}`;
    }
  } else if (
    status === 'ready' &&
    source === 'auto' &&
    activeSource === 'youtube' &&
    youtubeTranslated !== null
  ) {
    hint = youtubeProvenanceHint(youtubeTranslated);
  }

  return {
    status,
    activeSource,
    translation,
    progress,
    failureReason,
    cues: youtubeCues?.videoId === videoId ? youtubeCues.segments : null,
    fallbackCues:
      youtubeFallbackCues?.videoId === videoId
        ? youtubeFallbackCues.segments
        : null,
    cuesTranslated:
      youtubeCues?.videoId === videoId ? youtubeCues.translated : null,
    youtubeTranslated,
    aiFallback,
    ...copy,
    hint,
    retry,
    download,
    ensureYoutubeFallback,
    youtubeFallbackPending,
  };
}
