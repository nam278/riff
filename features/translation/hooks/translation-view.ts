/**
 * Translation view types and pure helpers shared by the request hook and the
 * side-panel composition.
 */

import type { AiConfig } from '@/features/ai/hooks/useAiConfig';
import type { AiFailureKind } from '@/lib/ai';
import type { Segment, TranscriptResult } from '@/lib/messages';
import type {
  ResolvedTranslationSource,
  RiffTranslationStatus,
  TranslationFailure,
  TranslationSource,
  YouTubeTranslationFailure,
} from '@/lib/translation';

export type TranslationView = {
  status: RiffTranslationStatus;
  activeSource: ResolvedTranslationSource | null;
  translation: string | null;
  progress: number | null;
  failureReason: TranslationFailure | null;
};

export type YouTubeLoad =
  | { kind: 'success'; result: Extract<TranscriptResult, { ok: true }> }
  | { kind: 'failure'; reason: YouTubeTranslationFailure };

export type UseRiffTranslationInput = {
  enabled: boolean;
  source: TranslationSource;
  text: string | null;
  /** Previous English sentence; empty in Nghe chép so hidden text never leaves. */
  context: string;
  range: { startMs: number; endMs: number } | null;
  videoId: string | null;
  tabId: number | null;
  ai: AiConfig;
  /** v1.14: prefer an existing VI track before YouTube auto-translation. */
  preferVietnameseCaptions: boolean;
  /** v1.21: `auto` tries AI after YouTube and before on-device. */
  preferAiOverOnDevice: boolean;
};

export type RiffTranslation = TranslationView & {
  /** The whole YouTube VI track, available once it loads. */
  cues: Segment[] | null;
  /**
   * v1.21: `tlang=vi` fetched when the native VI track had no cue for the
   * active riff. The list uses it for the native track's gaps.
   */
  fallbackCues: Segment[] | null;
  /** Provenance of `cues`: `true` = `tlang=vi`, `false` = native VI. */
  cuesTranslated: boolean | null;
  /** YouTube only: `true` = `tlang=vi`, `false` = native VI, `null` = no YouTube. */
  youtubeTranslated: boolean | null;
  /** `auto` fell back to on-device after AI could not run. */
  aiFallback: AiFailureKind | null;
  label: string;
  hint: string | null;
  action: 'download' | 'retry' | null;
  retry: () => void;
  download: () => void;
  /**
   * v1.21: lazily fetch `tlang=vi` for a native track's list gaps. `null`
   * means there is nothing to start; the list must not hold on-device rows.
   */
  ensureYoutubeFallback: () => Promise<void> | null;
  /** A lazy `tlang=vi` fetch is in flight; hold on-device list rows. */
  youtubeFallbackPending: boolean;
};

export const OFF: TranslationView = {
  status: 'off',
  activeSource: null,
  translation: null,
  progress: null,
  failureReason: null,
};

export function normalizeText(text: string | null): string | null {
  const trimmed = text?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

export function clampProgress(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function makeTranslationKey(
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
