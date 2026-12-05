import type { TranslationSource } from '@/lib/translation';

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
 * Static source explanations for the popup. They describe what the chosen
 * source does; none of them claim a live video/download state.
 */
const SOURCE_HINTS: Record<TranslationSource, string> = {
  auto: 'Tự động chọn nguồn; trạng thái dịch của video ở side panel.',
  'on-device': 'Dịch trên máy, không gửi chữ ra ngoài.',
  youtube: 'Dùng bản dịch có sẵn của YouTube.',
  ai: 'Gửi câu đang chọn tới provider AI đã cấu hình.',
};

/**
 * The popup has no active riff, so it only mirrors the saved translation
 * preference. Passing a neutral `ready` status plus a static source hint
 * keeps the bar useful without inventing a download/retry or live video state.
 */
export function popupTranslationSettings(
  preference: PopupTranslationPreference,
): TranslationSettings {
  return {
    enabled: preference.enabled,
    source: preference.source,
    status: 'ready',
    label: '',
    hint: SOURCE_HINTS[preference.source],
    action: null,
    progress: null,
    preferVietnameseCaptions: preference.preferVietnameseCaptions,
    preferAiOverOnDevice: preference.preferAiOverOnDevice,
    setEnabled: preference.setEnabled,
    setSource: preference.setSource,
    setPreferVietnameseCaptions: preference.setPreferVietnameseCaptions,
    setPreferAiOverOnDevice: preference.setPreferAiOverOnDevice,
    download: () => {
      // The popup never downloads a model or retries a video translation.
    },
    retry: () => {
      // See `download`: those actions belong to the side panel.
    },
  };
}
