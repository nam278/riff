import { describe, expect, it } from 'vitest';

import type { TranscriptFailureReason } from '@/lib/messages';
import {
  PAGE_SUBTITLE_SETTINGS_REQUEST,
  isFinalPageSubtitleTranscriptFailure,
  isFinalPageSubtitleTranslationFailure,
  isPageSubtitleAiRequest,
  isPageSubtitleAiResponse,
  isPageSubtitleSettings,
  isPageSubtitleSettingsMessage,
  isPageSubtitleSettingsRequest,
  isPageSubtitleSettingsResponse,
  isPageSubtitleTranscriptRequest,
  isPageSubtitleTranscriptResponse,
  pageSubtitleRetryDelayMs,
  pageSubtitleTranslationRetryDelayMs,
  pickPageSubtitleSettings,
  samePageSubtitleSettings,
  upcomingPageSubtitleSegments,
  type PageSubtitleSettings,
} from '@/lib/page-subtitle';
import { DEFAULT_PAGE_SUBTITLE_STYLE } from '@/lib/page-subtitle-style';
import { DEFAULT_SETTINGS } from '@/lib/storage';

const SETTINGS = pickPageSubtitleSettings({
  ...DEFAULT_SETTINGS,
  pageSubtitle: true,
  pageSubtitleInVideo: true,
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
      inVideo: true,
      practiceMode: 'watch',
      theme: 'dark',
      themeStyle: 'minimal',
      translationEnabled: true,
      translationSource: 'ai',
      preferVietnameseCaptions: true,
      style: DEFAULT_PAGE_SUBTITLE_STYLE,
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

  it('copies the nested style instead of aliasing settings', () => {
    const source = {
      ...DEFAULT_SETTINGS,
      pageSubtitleStyle: {
        ...DEFAULT_PAGE_SUBTITLE_STYLE,
        en: { ...DEFAULT_PAGE_SUBTITLE_STYLE.en, fontWeight: 700 },
      },
    };
    const picked = pickPageSubtitleSettings(source);

    expect(picked.style.en.fontWeight).toBe(700);
    expect(picked.style).not.toBe(source.pageSubtitleStyle);
    expect(picked.style.en).not.toBe(source.pageSubtitleStyle.en);
    expect(picked.style.vi).not.toBe(source.pageSubtitleStyle.vi);
    expect(picked.style.background).not.toBe(
      source.pageSubtitleStyle.background,
    );
  });

  it('keeps the feature on, below the video, with translation auto', () => {
    const defaults = pickPageSubtitleSettings(DEFAULT_SETTINGS);
    expect(defaults.enabled).toBe(true);
    expect(defaults.inVideo).toBe(false);
    expect(defaults.translationEnabled).toBe(false);
    expect(defaults.translationSource).toBe('auto');
    expect(defaults.preferVietnameseCaptions).toBe(true);
    expect(defaults.style).toEqual(DEFAULT_PAGE_SUBTITLE_STYLE);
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
    expect(
      samePageSubtitleSettings(SETTINGS, {
        ...SETTINGS,
        inVideo: false,
      }),
    ).toBe(false);
  });

  it('notices every nested style change', () => {
    const nested = (
      patch: Partial<typeof SETTINGS.style>,
    ): PageSubtitleSettings => ({
      ...SETTINGS,
      style: { ...SETTINGS.style, ...patch },
    });

    expect(
      samePageSubtitleSettings(
        SETTINGS,
        nested({
          en: { ...SETTINGS.style.en, fontWeight: 700 },
        }),
      ),
    ).toBe(false);
    expect(
      samePageSubtitleSettings(
        SETTINGS,
        nested({
          vi: { ...SETTINGS.style.vi, italic: true },
        }),
      ),
    ).toBe(false);
    expect(
      samePageSubtitleSettings(
        SETTINGS,
        nested({
          background: { ...SETTINGS.style.background, mode: 'custom' },
        }),
      ),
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
    const { inVideo: _inVideo, ...withoutPlacement } = SETTINGS;
    expect(isPageSubtitleSettings(withoutPlacement)).toBe(false);
    expect(isPageSubtitleSettings({ ...SETTINGS, inVideo: 'yes' })).toBe(false);
    const { style: _style, ...withoutStyle } = SETTINGS;
    expect(isPageSubtitleSettings(withoutStyle)).toBe(false);
    expect(isPageSubtitleSettings({ ...SETTINGS, style: null })).toBe(false);
    expect(
      isPageSubtitleSettings({
        ...SETTINGS,
        style: {
          ...SETTINGS.style,
          en: { ...SETTINGS.style.en, fontFamily: 'comic' },
        },
      }),
    ).toBe(false);
    expect(
      isPageSubtitleSettings({
        ...SETTINGS,
        style: {
          ...SETTINGS.style,
          background: { ...SETTINGS.style.background, mode: 'off' },
        },
      }),
    ).toBe(false);
    expect(isPageSubtitleSettings({ ...SETTINGS, lookup: null })).toBe(false);
    expect(
      isPageSubtitleSettings({
        ...SETTINGS,
        lookup: { ...SETTINGS.lookup, lookupPage: 'yes' },
      }),
    ).toBe(false);
  });
});

describe('upcomingPageSubtitleSegments', () => {
  const segments = [
    { id: 'seg_0', startMs: 0, endMs: 1_000, text: 'One' },
    { id: 'seg_1', startMs: 1_000, endMs: 2_000, text: 'Two' },
    { id: 'seg_2', startMs: 2_000, endMs: 3_000, text: 'Three' },
    { id: 'seg_3', startMs: 3_000, endMs: 4_000, text: 'Four' },
    { id: 'seg_4', startMs: 4_000, endMs: 5_000, text: 'Five' },
    { id: 'seg_5', startMs: 5_000, endMs: 6_000, text: 'Six' },
  ];

  it('returns the next three sentences after the active one, in order', () => {
    expect(
      upcomingPageSubtitleSegments(segments, 'seg_0').map(
        (segment) => segment.id,
      ),
    ).toEqual(['seg_1', 'seg_2', 'seg_3']);
  });

  it('skips empty text so three real sentences are still warmed', () => {
    const withBlank = [
      { id: 'seg_0', startMs: 0, endMs: 1_000, text: 'One' },
      { id: 'seg_1', startMs: 1_000, endMs: 2_000, text: 'Two' },
      { id: 'seg_2', startMs: 2_000, endMs: 3_000, text: '   ' },
      { id: 'seg_3', startMs: 3_000, endMs: 4_000, text: 'Four' },
      { id: 'seg_4', startMs: 4_000, endMs: 5_000, text: 'Five' },
    ];
    expect(
      upcomingPageSubtitleSegments(withBlank, 'seg_0').map(
        (segment) => segment.text,
      ),
    ).toEqual(['Two', 'Four', 'Five']);
  });

  it('returns fewer rows near the end and nothing for an unknown active id', () => {
    expect(
      upcomingPageSubtitleSegments(segments, 'seg_3').map(
        (segment) => segment.id,
      ),
    ).toEqual(['seg_4', 'seg_5']);
    expect(upcomingPageSubtitleSegments(segments, 'seg_5')).toEqual([]);
    expect(upcomingPageSubtitleSegments(segments, 'seg_missing')).toEqual([]);
    expect(upcomingPageSubtitleSegments(null, 'seg_0')).toEqual([]);
  });

  it('honours the requested count', () => {
    expect(upcomingPageSubtitleSegments(segments, 'seg_0', 1)).toHaveLength(1);
    expect(upcomingPageSubtitleSegments(segments, 'seg_0', 0)).toEqual([]);
    expect(upcomingPageSubtitleSegments(segments, 'seg_0', -1)).toEqual([]);
  });
});

describe('page subtitle retry policy', () => {
  it('treats no-captions as final unless an ad owns the player', () => {
    expect(isFinalPageSubtitleTranscriptFailure('no-captions')).toBe(true);
    expect(
      isFinalPageSubtitleTranscriptFailure('no-captions', { adShowing: true }),
    ).toBe(false);
  });

  it('retries transient transcript failures and ends definitive ones', () => {
    const transient: TranscriptFailureReason[] = [
      'empty-track',
      'parse-failed',
      'fetch-failed',
    ];
    const final: TranscriptFailureReason[] = [
      'blocked',
      'login-required',
      'live-unsupported',
      'not-translatable',
    ];

    for (const reason of transient) {
      expect(isFinalPageSubtitleTranscriptFailure(reason)).toBe(false);
    }
    // A watch URL can be live a tick before the new player element mounts.
    expect(isFinalPageSubtitleTranscriptFailure('no-video')).toBe(false);
    for (const reason of final) {
      expect(isFinalPageSubtitleTranscriptFailure(reason)).toBe(true);
    }
  });

  it('backs off exponentially and caps the English load', () => {
    expect(pageSubtitleRetryDelayMs(1)).toBe(1_000);
    expect(pageSubtitleRetryDelayMs(2)).toBe(2_000);
    expect(pageSubtitleRetryDelayMs(5)).toBe(16_000);
    expect(pageSubtitleRetryDelayMs(6)).toBe(30_000);
    expect(pageSubtitleRetryDelayMs(99)).toBe(30_000);
  });

  it('retries a VI cue miss but not a permanent translation failure', () => {
    for (const reason of [
      'no-captions',
      'empty-track',
      'parse-failed',
      'fetch-failed',
    ] as const) {
      expect(isFinalPageSubtitleTranslationFailure(reason)).toBe(false);
    }
    for (const reason of [
      'no-video',
      'blocked',
      'login-required',
      'live-unsupported',
      'not-translatable',
    ] as const) {
      expect(isFinalPageSubtitleTranslationFailure(reason)).toBe(true);
    }
  });

  it('backs off exponentially and caps the VI cue load', () => {
    expect(pageSubtitleTranslationRetryDelayMs(1)).toBe(5_000);
    expect(pageSubtitleTranslationRetryDelayMs(2)).toBe(10_000);
    expect(pageSubtitleTranslationRetryDelayMs(4)).toBe(40_000);
    expect(pageSubtitleTranslationRetryDelayMs(5)).toBe(60_000);
    expect(pageSubtitleTranslationRetryDelayMs(99)).toBe(60_000);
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
        context: '',
      }),
    ).toBe(true);
    expect(
      isPageSubtitleAiRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI',
        videoId: 'dQw4w9WgXcQ',
        text: 'Hello there.',
        context: 'Hi.',
      }),
    ).toBe(true);
    expect(
      isPageSubtitleAiRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI',
        videoId: 'dQw4w9WgXcQ',
        text: '  ',
        context: '',
      }),
    ).toBe(false);
    expect(
      isPageSubtitleAiRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI',
        videoId: 'dQw4w9WgXcQ',
        text: 'Hello there.',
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
