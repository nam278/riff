import { describe, expect, it } from 'vitest';

import type { TranscriptFailureReason } from '@/lib/messages';
import {
  PAGE_SUBTITLE_SETTINGS_REQUEST,
  isFinalPageSubtitleTranscriptFailure,
  isFinalPageSubtitleTranslationFailure,
  isPageSubtitleAiBatchRequest,
  isPageSubtitleAiBatchResponse,
  isPageSubtitleAiRequest,
  isPageSubtitleAiResponse,
  isPageSubtitleSettings,
  isPageSubtitleSettingsMessage,
  isPageSubtitleSettingsRequest,
  isPageSubtitleSettingsResponse,
  isPageSubtitleTranscriptRequest,
  isPageSubtitleTranscriptResponse,
  pageSubtitleRetryDelayMs,
  pageSubtitleAiPrefetchEligible,
  pageSubtitleAiPrefetchTargets,
  pageSubtitleTranslationRetryDelayMs,
  pickPageSubtitleSettings,
  samePageSubtitleSettings,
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
  themeStyle: 'studio',
  translationEnabled: true,
  translationSource: 'ai',
  lookupEnabled: true,
  lookupSelection: true,
  lookupDoubleClick: true,
  lookupAutoOpen: false,
  lookupPage: false,
});

describe('pageSubtitleAiPrefetchEligible', () => {
  const autoAi = {
    translationEnabled: true,
    translationSource: 'auto' as const,
    preferAiOverOnDevice: true,
    preferVietnameseCaptions: true,
  };

  it('keeps explicit AI always eligible', () => {
    expect(
      pageSubtitleAiPrefetchEligible(
        { ...autoAi, translationSource: 'ai', preferAiOverOnDevice: false },
        { loaded: false },
      ),
    ).toBe(true);
  });

  it('does not prefetch auto without the AI preference', () => {
    expect(
      pageSubtitleAiPrefetchEligible(
        { ...autoAi, preferAiOverOnDevice: false },
        { loaded: true },
      ),
    ).toBe(false);
  });

  it('is eligible once a native VI track has settled; targets are filtered', () => {
    expect(pageSubtitleAiPrefetchEligible(autoAi, { loaded: true })).toBe(true);
  });

  it('waits for the VI track before warming AI', () => {
    expect(pageSubtitleAiPrefetchEligible(autoAi, { loaded: false })).toBe(
      false,
    );
  });

  it('prefetches without a native preference', () => {
    expect(
      pageSubtitleAiPrefetchEligible(
        { ...autoAi, preferVietnameseCaptions: false },
        { loaded: false },
      ),
    ).toBe(true);
  });

  it('is off when translation is off', () => {
    expect(
      pageSubtitleAiPrefetchEligible(
        { ...autoAi, translationEnabled: false },
        { loaded: false },
      ),
    ).toBe(false);
  });
});

describe('pageSubtitleAiPrefetchTargets', () => {
  const segments = [
    { id: 'a', startMs: 0, endMs: 2000, text: 'A' },
    { id: 'b', startMs: 2000, endMs: 4000, text: 'B' },
    { id: 'c', startMs: 4000, endMs: 6000, text: 'C' },
  ];
  const targets = [
    { id: 'a', text: 'A', context: '' },
    { id: 'b', text: 'B', context: 'A' },
    { id: 'c', text: 'C', context: 'B' },
  ];

  it('drops targets a native VI track already covers', () => {
    expect(
      pageSubtitleAiPrefetchTargets(targets, segments, [
        { startMs: 0, endMs: 1000, text: 'A vi' },
      ]),
    ).toEqual([targets[1], targets[2]]);
  });

  it('keeps every target when there is no native track', () => {
    expect(pageSubtitleAiPrefetchTargets(targets, segments, null)).toEqual(
      targets,
    );
  });
});

describe('pickPageSubtitleSettings', () => {
  it('copies the page-subtitle, mode, theme, translation and lookup fields', () => {
    expect(SETTINGS).toEqual({
      enabled: true,
      inVideo: true,
      practiceMode: 'watch',
      theme: 'dark',
      themeStyle: 'studio',
      translationEnabled: true,
      translationSource: 'ai',
      preferVietnameseCaptions: true,
      preferAiOverOnDevice: false,
      style: DEFAULT_PAGE_SUBTITLE_STYLE,
      lookup: {
        lookupEnabled: true,
        lookupSelection: true,
        lookupDoubleClick: true,
        lookupAutoOpen: false,
        lookupPage: false,
        theme: 'dark',
        themeStyle: 'studio',
        translationEnabled: true,
        translationSource: 'ai',
        preferAiOverOnDevice: false,
        aiSignature: '',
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
    expect(defaults.preferAiOverOnDevice).toBe(false);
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
        preferAiOverOnDevice: true,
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
    expect(
      isPageSubtitleSettings({ ...SETTINGS, themeStyle: 'studio' }),
    ).toBe(true);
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
    const { preferAiOverOnDevice: _preferAi, ...withoutAiPreference } =
      SETTINGS;
    expect(isPageSubtitleSettings(withoutAiPreference)).toBe(true);
    expect(
      isPageSubtitleSettings({ ...SETTINGS, preferAiOverOnDevice: 'yes' }),
    ).toBe(false);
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

  it('validates the bounded AI batch seam', () => {
    const target = { text: 'Hello.', context: '' };
    expect(
      isPageSubtitleAiBatchRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI_BATCH',
        videoId: 'dQw4w9WgXcQ',
        targets: [target, { text: 'Next.', context: 'Hello.' }],
      }),
    ).toBe(true);
    expect(
      isPageSubtitleAiBatchRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI_BATCH',
        videoId: 'dQw4w9WgXcQ',
        targets: [],
      }),
    ).toBe(false);
    expect(
      isPageSubtitleAiBatchRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI_BATCH',
        videoId: 'dQw4w9WgXcQ',
        targets: [target, target, target, target],
      }),
    ).toBe(false);
    expect(
      isPageSubtitleAiBatchRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI_BATCH',
        videoId: 'dQw4w9WgXcQ',
        targets: [{ text: '  ', context: '' }],
      }),
    ).toBe(false);
    expect(
      isPageSubtitleAiBatchRequest({
        type: 'PAGE_SUBTITLE_TRANSLATE_AI_BATCH',
        videoId: 'dQw4w9WgXcQ',
        targets: [{ text: 'Hello.' }],
      }),
    ).toBe(false);

    expect(
      isPageSubtitleAiBatchResponse({
        ok: true,
        translations: ['Xin chào.', 'Tiếp theo.'],
      }),
    ).toBe(true);
    expect(
      isPageSubtitleAiBatchResponse({ ok: true, translations: [] }),
    ).toBe(false);
    expect(
      isPageSubtitleAiBatchResponse({ ok: true, translations: ['Xin chào.', ''] }),
    ).toBe(false);
    expect(isPageSubtitleAiBatchResponse({ ok: true })).toBe(false);
    expect(
      isPageSubtitleAiBatchResponse({ ok: false, error: 'ai-failed' }),
    ).toBe(true);
  });
});
