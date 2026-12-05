import { describe, expect, it } from 'vitest';

import {
  isLookupSettingsMessage,
  isLookupSettingsRequest,
  isLookupSettingsResponse,
  isPageLookupEnabled,
  isPageLookupSettings,
  lookupAiSignature,
  pickPageLookupSettings,
  samePageLookupSettings,
  type PageLookupSettings,
} from '@/lib/lookup-settings';
import { DEFAULT_SETTINGS } from '@/lib/storage';

const SETTINGS: PageLookupSettings = {
  lookupEnabled: true,
  lookupSelection: true,
  lookupDoubleClick: true,
  lookupAutoOpen: true,
  lookupPage: true,
  theme: 'system',
  themeStyle: 'comic',
  translationEnabled: false,
  translationSource: 'auto',
  preferAiOverOnDevice: false,
  aiSignature: '',
};

describe('page lookup settings bridge', () => {
  it('picks only the fields the page UI needs', () => {
    expect(pickPageLookupSettings(DEFAULT_SETTINGS)).toEqual(SETTINGS);
  });

  it('treats either lookup toggle as an off switch', () => {
    expect(isPageLookupEnabled(SETTINGS)).toBe(true);
    expect(
      isPageLookupEnabled({ ...SETTINGS, lookupEnabled: false }),
    ).toBe(false);
    expect(isPageLookupEnabled({ ...SETTINGS, lookupPage: false })).toBe(
      false,
    );
  });

  it('guards the settings request and response shapes', () => {
    expect(isLookupSettingsRequest({ type: 'GET_LOOKUP_SETTINGS' })).toBe(true);
    expect(isLookupSettingsRequest({ type: 'LOOKUP_TEXT', text: 'try' })).toBe(
      false,
    );
    expect(
      isLookupSettingsResponse({ ok: true, settings: SETTINGS }),
    ).toBe(true);
    expect(
      isLookupSettingsResponse({ ok: false, error: 'unavailable' }),
    ).toBe(true);
    expect(isLookupSettingsResponse({ ok: true, settings: {} })).toBe(false);
    expect(isLookupSettingsResponse({ ok: false, error: 'other' })).toBe(false);
  });

  it('guards the live update message and compares values', () => {
    expect(
      isLookupSettingsMessage({
        type: 'LOOKUP_SETTINGS_CHANGED',
        settings: SETTINGS,
      }),
    ).toBe(true);
    expect(
      isLookupSettingsMessage({
        type: 'LOOKUP_SETTINGS_CHANGED',
        settings: { ...SETTINGS, themeStyle: 'noir' },
      }),
    ).toBe(false);
    expect(isPageLookupSettings(SETTINGS)).toBe(true);
    expect(
      isPageLookupSettings({ ...SETTINGS, themeStyle: 'studio' }),
    ).toBe(true);
    expect(
      samePageLookupSettings(SETTINGS, { ...SETTINGS, theme: 'dark' }),
    ).toBe(false);
    expect(
      samePageLookupSettings(SETTINGS, { ...SETTINGS, lookupPage: false }),
    ).toBe(false);
    expect(
      samePageLookupSettings(SETTINGS, { ...SETTINGS, aiSignature: 'x' }),
    ).toBe(false);
  });

  it('fingerprints the AI config that can change a page gloss', () => {
    const base = {
      aiProvider: 'opencode-go',
      aiModel: 'model',
      aiEffort: 'low',
      aiManualBaseUrl: '',
    };
    expect(lookupAiSignature(base, false)).not.toBe(
      lookupAiSignature(base, true),
    );
    expect(lookupAiSignature({ ...base, aiModel: 'other' }, false)).not.toBe(
      lookupAiSignature(base, false),
    );
    expect(lookupAiSignature({ ...base, aiEffort: 'high' }, false)).not.toBe(
      lookupAiSignature(base, false),
    );
    expect(
      lookupAiSignature(
        { ...base, aiManualBaseUrl: 'https://api.example.com/v1' },
        false,
      ),
    ).not.toBe(lookupAiSignature(base, false));
  });
});
