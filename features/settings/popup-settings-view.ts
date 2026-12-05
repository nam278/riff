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
 * The popup has no active riff, so it only mirrors the saved translation
 * preference. Passing a neutral `ready` status keeps the source picker and
 * toggles visible without inventing a download/retry state for a video the
 * popup cannot see.
 */
export function popupTranslationSettings(
  preference: PopupTranslationPreference,
): TranslationSettings {
  return {
    enabled: preference.enabled,
    source: preference.source,
    status: 'ready',
    label: '',
    hint: null,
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
