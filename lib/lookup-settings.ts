/**
 * The settings slice the page-wide lookup needs. `chrome.storage.local` is
 * restricted to trusted extension contexts, so content scripts cannot read the
 * index directly (design spec §9/§16). The background reads the index and
 * relays this slice over runtime messages instead.
 */

import type { Settings } from './storage';
import { isThemeStyle } from './theme';
import { isTranslationSource } from './translation';

export type PageLookupSettings = Pick<
  Settings,
  | 'lookupEnabled'
  | 'lookupSelection'
  | 'lookupDoubleClick'
  | 'lookupAutoOpen'
  | 'lookupPage'
  | 'theme'
  | 'themeStyle'
  | 'translationEnabled'
  | 'translationSource'
  | 'preferAiOverOnDevice'
>;

export type LookupSettingsRequest = { type: 'GET_LOOKUP_SETTINGS' };

export type LookupSettingsMessage = {
  type: 'LOOKUP_SETTINGS_CHANGED';
  settings: PageLookupSettings;
};

export type LookupSettingsResponse =
  | { ok: true; settings: PageLookupSettings }
  | { ok: false; error: 'unavailable' };

export const LOOKUP_SETTINGS_REQUEST: LookupSettingsRequest = {
  type: 'GET_LOOKUP_SETTINGS',
};

const PAGE_LOOKUP_FIELDS = [
  'lookupEnabled',
  'lookupSelection',
  'lookupDoubleClick',
  'lookupAutoOpen',
  'lookupPage',
  'theme',
  'themeStyle',
  'translationEnabled',
  'translationSource',
  'preferAiOverOnDevice',
] as const satisfies readonly (keyof PageLookupSettings)[];

export function pickPageLookupSettings(settings: Settings): PageLookupSettings {
  return {
    lookupEnabled: settings.lookupEnabled,
    lookupSelection: settings.lookupSelection,
    lookupDoubleClick: settings.lookupDoubleClick,
    lookupAutoOpen: settings.lookupAutoOpen,
    lookupPage: settings.lookupPage,
    theme: settings.theme,
    themeStyle: settings.themeStyle,
    translationEnabled: settings.translationEnabled,
    translationSource: settings.translationSource,
    preferAiOverOnDevice: settings.preferAiOverOnDevice,
  };
}

export function isPageLookupEnabled(settings: PageLookupSettings): boolean {
  return settings.lookupEnabled && settings.lookupPage;
}

export function isLookupSettingsRequest(
  value: unknown,
): value is LookupSettingsRequest {
  return isRecord(value) && value.type === 'GET_LOOKUP_SETTINGS';
}

export function isLookupSettingsResponse(
  value: unknown,
): value is LookupSettingsResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return isPageLookupSettings(value.settings);
  }
  return value.ok === false && value.error === 'unavailable';
}

export function isLookupSettingsMessage(
  value: unknown,
): value is LookupSettingsMessage {
  return (
    isRecord(value) &&
    value.type === 'LOOKUP_SETTINGS_CHANGED' &&
    isPageLookupSettings(value.settings)
  );
}

export function isPageLookupSettings(
  value: unknown,
): value is PageLookupSettings {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.lookupEnabled === 'boolean' &&
    typeof value.lookupSelection === 'boolean' &&
    typeof value.lookupDoubleClick === 'boolean' &&
    typeof value.lookupAutoOpen === 'boolean' &&
    typeof value.lookupPage === 'boolean' &&
    (value.theme === 'light' ||
      value.theme === 'dark' ||
      value.theme === 'system') &&
    isThemeStyle(value.themeStyle) &&
    typeof value.translationEnabled === 'boolean' &&
    isTranslationSource(value.translationSource) &&
    typeof value.preferAiOverOnDevice === 'boolean'
  );
}

export function samePageLookupSettings(
  left: PageLookupSettings,
  right: PageLookupSettings,
): boolean {
  return PAGE_LOOKUP_FIELDS.every((field) => left[field] === right[field]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
