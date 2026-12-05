import {
  isTranslationSource,
  type RiffTranslationStatus,
  type TranslationSource,
} from '@/lib/translation';

/** Port carried only while the popup and an open side panel coexist. */
export const TRANSLATION_STATUS_PORT = 'riff-translation-status';

/** The slice of the panel's translation state the popup mirrors. */
export type SharedTranslationStatus = {
  enabled: boolean;
  source: TranslationSource;
  status: RiffTranslationStatus;
  label: string;
  hint: string | null;
  action: 'download' | 'retry' | null;
  progress: number | null;
};

export type TranslationStatusBridgeMessage =
  | { kind: 'status'; status: SharedTranslationStatus }
  | { kind: 'get' }
  | { kind: 'download' }
  | { kind: 'retry' };

const TRANSLATION_STATUSES: ReadonlySet<RiffTranslationStatus> = new Set([
  'off',
  'checking',
  'unsupported',
  'unavailable',
  'downloadable',
  'downloading',
  'ready',
  'error',
  'not-translatable',
  'missing',
]);

export function isSharedTranslationStatus(
  value: unknown,
): value is SharedTranslationStatus {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.enabled === 'boolean' &&
    isTranslationSource(candidate.source) &&
    typeof candidate.status === 'string' &&
    TRANSLATION_STATUSES.has(candidate.status as RiffTranslationStatus) &&
    typeof candidate.label === 'string' &&
    (candidate.hint === null || typeof candidate.hint === 'string') &&
    (candidate.action === null ||
      candidate.action === 'download' ||
      candidate.action === 'retry') &&
    (candidate.progress === null ||
      (typeof candidate.progress === 'number' &&
        Number.isFinite(candidate.progress)))
  );
}

export function isTranslationStatusBridgeMessage(
  value: unknown,
): value is TranslationStatusBridgeMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (candidate.kind === 'status') {
    return isSharedTranslationStatus(candidate.status);
  }
  return (
    candidate.kind === 'get' ||
    candidate.kind === 'download' ||
    candidate.kind === 'retry'
  );
}
