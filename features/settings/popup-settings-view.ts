import type { PopupTranslationStatus } from '@/features/translation/popup-translation-readiness';

import type { TranslationSettings } from './settings-types';

type PopupTranslationPreference = Pick<
  TranslationSettings,
  | 'enabled'
  | 'source'
  | 'preferVietnameseCaptions'
  | 'preferAiOverOnDevice'
  | 'setEnabled'
  | 'setSource'
  | 'setPreferVietnameseCaptions'
  | 'setPreferAiOverOnDevice'
>;

/**
 * Last-resort copy before the readiness probe resolves. It never tells the
 * learner to open the side panel just to read the status.
 */
const SOURCE_HINTS: Record<TranslationSettings['source'], string> = {
  auto: 'Tự động chọn nguồn dịch cho video đang mở.',
  'on-device': 'Dịch trên máy, không gửi chữ ra ngoài.',
  youtube: 'Dùng bản dịch/phụ đề có sẵn của YouTube.',
  ai: 'Gửi câu đang chọn tới provider AI đã cấu hình.',
};

/**
 * The popup has no video/drill session, so it shows a read-only readiness
 * probe for the selected source instead of the side panel's live riff status.
 * When the probe has not resolved yet, it shows a checking row rather than a
 * fabricated "ready" badge.
 */
export function popupTranslationSettings(
  preference: PopupTranslationPreference,
  readiness: PopupTranslationStatus | null = null,
): TranslationSettings {
  const current =
    readiness !== null &&
    readiness.enabled === preference.enabled &&
    readiness.source === preference.source
      ? readiness
      : null;

  return {
    enabled: preference.enabled,
    source: preference.source,
    status: current?.status ?? 'checking',
    label: current?.label ?? 'Đang kiểm tra',
    hint: current === null ? SOURCE_HINTS[preference.source] : current.hint,
    action: current?.action ?? null,
    progress: current?.progress ?? null,
    preferVietnameseCaptions: preference.preferVietnameseCaptions,
    preferAiOverOnDevice: preference.preferAiOverOnDevice,
    setEnabled: preference.setEnabled,
    setSource: preference.setSource,
    setPreferVietnameseCaptions: preference.setPreferVietnameseCaptions,
    setPreferAiOverOnDevice: preference.setPreferAiOverOnDevice,
    download: () => {
      // Model downloads stay in the side panel; the popup is read-only.
    },
    retry: () => {
      // Retry stays in the side panel; the popup is read-only.
    },
  };
}
