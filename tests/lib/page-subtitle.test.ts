import { describe, expect, it } from 'vitest';

import {
  PAGE_SUBTITLE_SETTINGS_REQUEST,
  isPageSubtitleAiRequest,
  isPageSubtitleAiResponse,
  isPageSubtitleSettings,
  isPageSubtitleSettingsMessage,
  isPageSubtitleSettingsRequest,
  isPageSubtitleSettingsResponse,
  isPageSubtitleTranscriptRequest,
  isPageSubtitleTranscriptResponse,
  pickPageSubtitleSettings,
  samePageSubtitleSettings,
  type PageSubtitleSettings,
} from '@/lib/page-subtitle';
import { DEFAULT_SETTINGS } from '@/lib/storage';

const SETTINGS = pickPageSubtitleSettings({
  ...DEFAULT_SETTINGS,
  pageSubtitle: true,
  practiceMode: 'watch',
  theme: 'dark',
  themeStyle: 'minimal',
  translationEnabled: true,
  translationSource: 'ai',
  lookupEnabled: true,
  lookupSelection: true,
  lookupDoubleClick: true,
  lookupAutoOpen: false,
  lookupPage: false,
});

describe('pickPageSubtitleSettings', () => {
  it('copies the page-subtitle, mode, theme, translation and lookup fields', () => {
    expect(SETTINGS).toEqual({
      enabled: true,
      practiceMode: 'watch',
      theme: 'dark',
      themeStyle: 'minimal',
      translationEnabled: true,
      translationSource: 'ai',
      preferVietnameseCaptions: true,
      lookup: {
        lookupEnabled: true,
        lookupSelection: true,
        lookupDoubleClick: true,
        lookupAutoOpen: false,
        lookupPage: false,
        theme: 'dark',
        themeStyle: 'minimal',
      },
    });
  });

  it('keeps the feature on by default and the translation source auto', () => {
    const defaults = pickPageSubtitleSettings(DEFAULT_SETTINGS);
    expect(defaults.enabled).toBe(true);
    expect(defaults.translationEnabled).toBe(false);
    expect(defaults.translationSource).toBe('auto');
    expect(defaults.preferVietnameseCaptions).toBe(true);
  });
});

describe('samePageSubtitleSettings', () => {
  it('compares every field, including the nested lookup slice', () => {
    expect(samePageSubtitleSettings(SETTINGS, { ...SETTINGS })).toBe(true);
    expect(
      samePageSubtitleSettings(SETTINGS, {
        ...SETTINGS,
        lookup: { ...SETTINGS.lookup, lookupAutoOpen: true },
      }),
    ).toBe(false);
    expect(
      samePageSubtitleSettings(SETTINGS, {
        ...SETTINGS,
        translationSource: 'youtube',
      }),
    ).toBe(false);
    expect(
      samePageSubtitleSettings(SETTINGS, {
        ...SETTINGS,
        preferVietnameseCaptions: false,
      }),
    ).toBe(false);
  });
});

describe('isPageSubtitleSettings', () => {
  it('accepts a complete settings slice', () => {
    expect(isPageSubtitleSettings(SETTINGS)).toBe(true);
    expect(isPageSubtitleSettings({ ...SETTINGS, translationSource: 'youtube' })).toBe(
      true,
    );
  });

  it('rejects malformed slices', () => {
    expect(isPageSubtitleSettings(null)).toBe(false);
    expect(isPageSubtitleSettings('page')).toBe(false);
    expect(isPageSubtitleSettings({ ...SETTINGS, practiceMode: 'drill' })).toBe(
      false,
    );
    expect(isPageSubtitleSettings({ ...SETTINGS, translationSource: 'local' })).toBe(
      false,
    );
    const { preferVietnameseCaptions: _prefer, ...withoutPreference } = SETTINGS;
    expect(isPageSubtitleSettings(withoutPreference)).toBe(false);
    expect(isPageSubtitleSettings({ ...SETTINGS, lookup: null })).toBe(false);
    expect(
      isPageSubtitleSettings({
        ...SETTINGS,
        lookup: { ...SETTINGS.lookup, lookupPage: 'yes' },
      }),
    ).toBe(false);
  });
});

describe('message guards', () => {
  it('recognizes the settings request', () => {
    expect(isPageSubtitleSettingsRequest(PAGE_SUBTITLE_SETTINGS_REQUEST)).toBe(
      true,
    );
    expect(isPageSubtitleSettingsRequest({ type: 'OTHER' })).toBe(false);
  });

  it('recognizes the settings broadcast and response', () => {
    const message = {
      type: 'PAGE_SUBTITLE_SETTINGS_CHANGED',
      settings: SETTINGS,
    } as const;
    expect(isPageSubtitleSettingsMessage(message)).toBe(true);
    expect(
      isPageSubtitleSettingsMessage({ ...message, settings: { enabled: true } }),
    ).toBe(false);

    expect(isPageSubtitleSettingsResponse({ ok: true, settings: SETTINGS })).toBe(
      true,
    );
    expect(
      isPageSubtitleSettingsResponse({ ok: false, error: 'unavailable' }),
    ).toBe(true);
    expect(isPageSubtitleSettingsResponse({ ok: false, error: 'nope' })).toBe(
      false,
    );
  });

  it('validates transcript requests and responses', () => {
    expect(
      isPageSubtitleTranscriptRequest({
        type: 'PAGE_SUBTITLE_TRANSCRIPT',
        videoId: 'dQw4w9WgXcQ',
      }),
    ).toBe(true);
    expect(
      isPageSubtitleTranscriptRequest({
        type: 'PAGE_SUBTITLE_TRANSCRIPT',
        videoId: 'dQw4w9WgXcQ',
        translateTo: 'vi',
        preferNativeVi: true,
      }),
    ).toBe(true);
    expect(
      isPageSubtitleTranscriptRequest({
        type: 'PAGE_SUBTITLE_TRANSCRIPT',
        videoId: 'dQw4w9WgXcQ',
        preferNativeVi: 'yes',
      }),
    ).toBe(false);
    expect(
      isPageSubtitleTranscriptRequest({
        type: 'PAGE_SUBTITLE_TRANSCRIPT',
        videoId: '',
      }),
    ).toBe(false);
    expect(
      isPageSubtitleTranscriptRequest({
        type: 'PAGE_SUBTITLE_TRANSCRIPT',
        videoId: 'dQw4w9WgXcQ',
        translateTo: 'fr',
      }),
    ).toBe(false);

    expect(
      isPageSubtitleTranscriptResponse({
        ok: true,
        result: { ok: false, reason: 'no-captions' },
      }),
    ).toBe(true);
    expect(
      isPageSubtitleTranscriptResponse({ ok: false, error: 'no-youtube-tab' }),
    ).toBe(true);
    expect(isPageSubtitleTranscriptResponse({ ok: true, result: null })).toBe(
      false,
    );
  });

  it('validates the AI translation seam', () => {
    expect(
      isPageSubtitleAiRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI',
        videoId: 'dQw4w9WgXcQ',
        text: 'Hello there.',
      }),
    ).toBe(true);
    expect(
      isPageSubtitleAiRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI',
        videoId: 'dQw4w9WgXcQ',
        text: '  ',
      }),
    ).toBe(false);

    expect(
      isPageSubtitleAiResponse({ ok: true, translation: 'Xin chào.' }),
    ).toBe(true);
    expect(isPageSubtitleAiResponse({ ok: true, translation: null })).toBe(true);
    expect(isPageSubtitleAiResponse({ ok: true, translation: ' ' })).toBe(false);
    expect(
      isPageSubtitleAiResponse({ ok: false, error: 'not-configured' }),
    ).toBe(true);
  });
});
