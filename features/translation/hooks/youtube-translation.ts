/**
 * YouTube `tlang=vi` track loader. One fetch carries every cue, so the result
 * is cached per video for the session.
 */

import { isRouteError, isTranscriptResult } from '@/app/sidepanel/guards';
import { sendRouteMessage } from '@/app/sidepanel/messaging';
import type { TranscriptResult } from '@/lib/messages';
import {
  YOUTUBE_TRANSLATION_LANG,
  shouldRetryYouTubeTranslation,
  youtubeTranslationCacheKey,
} from '@/lib/translation';

import type { YouTubeLoad } from './translation-view';

type LoadYouTubeTranslationInput = {
  videoId: string;
  tabId: number | null;
  cache: Map<string, Extract<TranscriptResult, { ok: true }>>;
  isCurrent: () => boolean;
  preferNativeVi: boolean;
};

export async function loadYouTubeTranslation({
  videoId,
  tabId,
  cache,
  isCurrent,
  preferNativeVi,
}: LoadYouTubeTranslationInput): Promise<YouTubeLoad | null> {
  const cacheKey = youtubeTranslationCacheKey(videoId, preferNativeVi);
  const cached = cache.get(cacheKey);
  if (cached) {
    return { kind: 'success', result: cached };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await sendRouteMessage({
      type: 'FETCH_TRANSCRIPT',
      tabId: tabId ?? undefined,
      videoId,
      translateTo: YOUTUBE_TRANSLATION_LANG,
      preferNativeVi,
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
      if (!response.lang.toLowerCase().startsWith('vi')) {
        return { kind: 'failure', reason: 'fetch-failed' };
      }
      cache.set(cacheKey, response);
      return { kind: 'success', result: response };
    }
    if (attempt === 0 && shouldRetryYouTubeTranslation(response.reason)) {
      continue;
    }
    return { kind: 'failure', reason: response.reason };
  }

  return { kind: 'failure', reason: 'fetch-failed' };
}
