/**
 * Riff translation orchestration (tickets #16–#17).
 *
 * Resolves the preferred source (`auto` uses on-device only when the model is
 * already available), translates the active riff with Chrome's on-device
 * Translator or YouTube's `tlang=vi` captions, and keeps the English drill
 * state untouched. Every async result is checked against a request id so a
 * late reply can never overwrite a newer riff/video/source.
 */

import { isAiFailureKind } from '@/lib/ai';
import { translationStatusCopy } from '@/lib/translation';

import { aiTranslationFailureCopy } from '../ai-translation';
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
  const { range, source, text, videoId } = input;
  const rangeStart = range?.startMs ?? null;
  const rangeEnd = range?.endMs ?? null;
  const { view, translatedKeyRef, youtubeCues, retry, download } =
    useTranslationRequest(input);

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
        : source === 'ai'
          ? 'ai'
          : null
    : view.activeSource;
  const translation = stale ? null : view.translation;
  const progress = stale ? null : view.progress;
  const failureReason = stale ? null : view.failureReason;
  const aiHint =
    activeSource === 'ai' && isAiFailureKind(failureReason)
      ? aiTranslationFailureCopy(failureReason)
      : null;
  const copy = translationStatusCopy(
    status,
    activeSource,
    progress,
    failureReason,
    aiHint,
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
