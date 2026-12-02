/**
 * Read-only subtitle strip under the YouTube player (v1.11).
 *
 * The side panel owns the sentence and its translation; this contract carries
 * the already-normalized pair over a long-lived port. Keeping it pure means the
 * payload rules are testable without Chrome or the page DOM.
 */

import type { Segment } from './messages';

/** Port opened by the side panel and accepted by the page-subtitle script. */
export const PAGE_SUBTITLE_PORT = 'riff-page-subtitle';

export type PageSubtitleState = {
  videoId: string;
  segmentId: string;
  text: string;
  /** Vietnamese translation, or null when translation is off/not ready. */
  translation: string | null;
};

export type PageSubtitleInput = {
  /** Setting on, panel ready, and the current mode may show sentences. */
  enabled: boolean;
  isAd: boolean;
  videoId: string | null;
  segment: Pick<Segment, 'id' | 'text'> | null;
  translation: string | null;
};

/**
 * Build the payload the page bar renders. Nghe chép never calls this with a
 * sentence; the side panel disables the port for the whole mode.
 */
export function makePageSubtitleState(
  input: PageSubtitleInput,
): PageSubtitleState | null {
  if (!input.enabled || input.isAd || !input.videoId || !input.segment) {
    return null;
  }

  const text = input.segment.text.trim();
  if (text.length === 0) {
    return null;
  }

  const translation = input.translation?.trim() ?? '';
  return {
    videoId: input.videoId,
    segmentId: input.segment.id,
    text,
    translation: translation.length > 0 ? translation : null,
  };
}

/** Validate a port message before it reaches the page UI. */
export function isPageSubtitleState(
  value: unknown,
): value is PageSubtitleState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;
  return (
    typeof record.videoId === 'string' &&
    record.videoId.length > 0 &&
    typeof record.segmentId === 'string' &&
    record.segmentId.length > 0 &&
    typeof record.text === 'string' &&
    record.text.trim().length > 0 &&
    (record.translation === null ||
      (typeof record.translation === 'string' &&
        record.translation.trim().length > 0))
  );
}
