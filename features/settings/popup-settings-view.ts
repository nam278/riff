import type { SharedTranslationStatus } from '@/features/translation/translation-status-bridge';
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

export type PopupTranslationActions = {
  download: () => void;
  retry: () => void;
};

/**
 * Static source explanations for the popup when no side panel is open. They
 * describe what the chosen source does; none of them claim a live video or
 * download state.
 */
const SOURCE_HINTS: Record<TranslationSource, string> = {
  auto: 'Tự động chọn nguồn; trạng thái dịch của video ở side panel.',
  'on-device': 'Dịch trên máy, không gửi chữ ra ngoài.',
  youtube: 'Dùng bản dịch có sẵn của YouTube.',
  ai: 'Gửi câu đang chọn tới provider AI đã cấu hình.',
};

const NOOP_ACTIONS: PopupTranslationActions = {
  download: () => {
    // No side panel is open to run the action.
  },
  retry: () => {
    // See `download`.
  },
};

/**
 * The popup has no video/drill state of its own. While a side panel is open,
 * it mirrors that panel's translation status (including real download/retry
 * actions) over a short-lived port. With no panel, it falls back to a neutral
 * `ready` badge and the static source hint instead of inventing video state.
 */
export function popupTranslationSettings(
  preference: PopupTranslationPreference,
  shared: SharedTranslationStatus | null = null,
  actions: PopupTranslationActions = NOOP_ACTIONS,
): TranslationSettings {
  const live =
    shared !== null &&
    shared.enabled === preference.enabled &&
    shared.source === preference.source
      ? shared
      : null;

  return {
    enabled: preference.enabled,
    source: preference.source,
    status: live ? live.status : 'ready',
    label: live ? live.label : 'Sẵn sàng',
    hint: live ? live.hint : SOURCE_HINTS[preference.source],
    action: live ? live.action : null,
    progress: live ? live.progress : null,
    preferVietnameseCaptions: preference.preferVietnameseCaptions,
    preferAiOverOnDevice: preference.preferAiOverOnDevice,
    setEnabled: preference.setEnabled,
    setSource: preference.setSource,
    setPreferVietnameseCaptions: preference.setPreferVietnameseCaptions,
    setPreferAiOverOnDevice: preference.setPreferAiOverOnDevice,
    download: actions.download,
    retry: actions.retry,
  };
}
