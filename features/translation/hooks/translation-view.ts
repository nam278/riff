/**
 * Translation view types and pure helpers shared by the request hook and the
 * side-panel composition.
 */

import type { AiConfig } from '@/features/ai/hooks/useAiConfig';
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
