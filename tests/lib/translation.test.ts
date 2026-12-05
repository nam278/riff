import { describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_TRANSLATION_SOURCE,
  TRANSLATION_SOURCE_LANG,
  activeSourceFor,
  allowsOnDeviceFallback,
  isTranslationSource,
  listNeedsTlangForNativeGaps,
  listUsesYoutubeCues,
  listUsesYouTubeFallback,
  mergeListTranslations,
  TRANSLATION_TARGET_LANG,
  YOUTUBE_TRANSLATION_LANG,
  createTranslatorClient,
  nextAiContextTargets,
  onDeviceStatusCopy,
  orderSegmentTranslationQueue,
  previousSegmentText,
  primaryTranslationSource,
  readOnDeviceTranslation,
  readTranslatorPort,
  segmentTranslationsFromCues,
  shouldRememberYouTubeFailure,
  shouldRetryYouTubeTranslation,
  translationForRange,
  translationSourceLabel,
  translationStatusCopy,
  writeOnDeviceTranslation,
  youtubeProvenanceHint,
  youtubeTranslationCacheKey,
  youtubeTranslationHint,
  type TranslatorCreateOptions,
  type TranslatorPort,
} from '@/lib/translation';

const OPTIONS = {
  sourceLanguage: TRANSLATION_SOURCE_LANG,
  targetLanguage: TRANSLATION_TARGET_LANG,
};

function fakePort(overrides: Partial<TranslatorPort> = {}): TranslatorPort {
  return {
    availability: vi.fn(async () => 'available' as const),
    create: vi.fn(async () => ({ translate: vi.fn(async (text: string) => `vi:${text}`) })),
    ...overrides,
  };
}

describe('readTranslatorPort', () => {
  it('returns null when the global Translator API is absent or incomplete', () => {
    expect(readTranslatorPort(undefined)).toBeNull();
    expect(readTranslatorPort({})).toBeNull();
    expect(readTranslatorPort({ Translator: {} })).toBeNull();
    expect(
      readTranslatorPort({ Translator: { availability: () => 'available' } }),
    ).toBeNull();
    expect(
      readTranslatorPort({ Translator: { create: () => ({}) } }),
    ).toBeNull();
  });

  it('binds the global availability and create methods', async () => {
    const availability = vi.fn(async () => 'available' as const);
    const create = vi.fn(async () => ({
      translate: async (text: string) => `vi:${text}`,
    }));
    const port = readTranslatorPort({ Translator: { availability, create } });

    expect(port).not.toBeNull();
    await expect(port?.availability(OPTIONS)).resolves.toBe('available');
    const translator = await port?.create(OPTIONS);
    await expect(translator?.translate('hello')).resolves.toBe('vi:hello');
    expect(availability).toHaveBeenCalledWith(OPTIONS);
    expect(create).toHaveBeenCalledWith(OPTIONS);
  });
});

describe('onDeviceStatusCopy', () => {
  it('offers a download action when the model needs a user gesture', () => {
    expect(onDeviceStatusCopy('downloadable')).toMatchObject({
      label: 'Cần tải gói',
      action: 'download',
    });
  });

  it('shows download progress and hides the action while downloading', () => {
    const copy = onDeviceStatusCopy('downloading', 0.42);
    expect(copy.label).toBe('Đang tải 42%');
    expect(copy.action).toBeNull();
  });

  it('explains unsupported and unavailable browsers with a retry', () => {
    expect(onDeviceStatusCopy('unsupported')).toMatchObject({
      action: 'retry',
    });
    expect(onDeviceStatusCopy('unsupported').hint).toContain('chưa hỗ trợ');
    expect(onDeviceStatusCopy('unavailable')).toMatchObject({
      action: 'retry',
    });
  });

  it('labels a ready translation and a failed one', () => {
    expect(onDeviceStatusCopy('ready')).toEqual({
      label: 'On-device',
      hint: null,
      action: null,
    });
    expect(onDeviceStatusCopy('error')).toMatchObject({
      label: 'Lỗi dịch',
      action: 'retry',
    });
  });
});

describe('translation source rules', () => {
  it('recognises every source and derives the pending source', () => {
    expect(isTranslationSource('auto')).toBe(true);
    expect(isTranslationSource('on-device')).toBe(true);
    expect(isTranslationSource('youtube')).toBe(true);
    expect(isTranslationSource('ai')).toBe(true);
    expect(isTranslationSource('other')).toBe(false);
    expect(activeSourceFor('auto')).toBeNull();
    expect(activeSourceFor('on-device')).toBe('on-device');
    expect(activeSourceFor('youtube')).toBe('youtube');
    expect(activeSourceFor('ai')).toBe('ai');
  });

  it('defaults to auto and labels every choice', () => {
    expect(DEFAULT_TRANSLATION_SOURCE).toBe('auto');
    expect(translationSourceLabel('auto')).toBe('Tự động');
    expect(translationSourceLabel('on-device')).toBe('On-device');
    expect(translationSourceLabel('youtube')).toBe('YouTube');
    expect(translationSourceLabel('ai')).toBe('AI');
  });

  it('starts auto on YouTube and keeps explicit sources direct', () => {
    expect(primaryTranslationSource('auto')).toBe('youtube');
    expect(primaryTranslationSource('on-device')).toBe('on-device');
    expect(primaryTranslationSource('youtube')).toBe('youtube');
    expect(primaryTranslationSource('ai')).toBe('ai');
  });

  it('allows the on-device fallback only for auto', () => {
    expect(allowsOnDeviceFallback('auto')).toBe(true);
    expect(allowsOnDeviceFallback('on-device')).toBe(false);
    expect(allowsOnDeviceFallback('youtube')).toBe(false);
    expect(allowsOnDeviceFallback('ai')).toBe(false);
  });

  it('keeps auto list cues while explicit YouTube needs its own resolve', () => {
    expect(listUsesYoutubeCues('auto', 'youtube', true)).toBe(true);
    expect(listUsesYoutubeCues('auto', 'on-device', true)).toBe(true);
    expect(listUsesYoutubeCues('auto', 'on-device', false)).toBe(false);
    expect(listUsesYoutubeCues('youtube', 'youtube', true)).toBe(true);
    expect(listUsesYoutubeCues('youtube', 'youtube', false)).toBe(false);
    expect(listUsesYoutubeCues('on-device', 'on-device', true)).toBe(false);
    expect(listUsesYoutubeCues('ai', 'ai', true)).toBe(false);
  });

  it('keeps native VI primary and tlang secondary when AI is preferred', () => {
    expect(
      listUsesYoutubeCues('auto', 'youtube', true, {
        preferAiOverOnDevice: true,
        youtubeTranslated: false,
      }),
    ).toBe(true);
    expect(
      listUsesYoutubeCues('auto', 'youtube', true, {
        preferAiOverOnDevice: true,
        youtubeTranslated: true,
      }),
    ).toBe(false);
    expect(
      listUsesYoutubeCues('auto', 'on-device', true, {
        preferAiOverOnDevice: true,
        youtubeTranslated: true,
        tlangPrimary: true,
      }),
    ).toBe(true);
    expect(
      listUsesYoutubeCues('auto', 'ai', true, {
        preferAiOverOnDevice: true,
        youtubeTranslated: true,
      }),
    ).toBe(false);
  });

  it('shows the secondary tlang map only after AI fails', () => {
    expect(
      listUsesYouTubeFallback('auto', true, {
        preferAiOverOnDevice: true,
        tlangActive: true,
      }),
    ).toBe(true);
    expect(
      listUsesYouTubeFallback('auto', true, {
        preferAiOverOnDevice: true,
        tlangActive: false,
      }),
    ).toBe(false);
    expect(
      listUsesYouTubeFallback('auto', true, {
        preferAiOverOnDevice: false,
        tlangActive: true,
      }),
    ).toBe(false);
    expect(
      listUsesYouTubeFallback('auto', false, {
        preferAiOverOnDevice: true,
        tlangActive: true,
      }),
    ).toBe(false);
    expect(
      listUsesYouTubeFallback('youtube', true, {
        preferAiOverOnDevice: true,
        tlangActive: true,
      }),
    ).toBe(false);
  });

  it('remembers only dead-track failures, never per-riff gaps', () => {
    expect(shouldRememberYouTubeFailure('no-captions')).toBe(true);
    expect(shouldRememberYouTubeFailure('not-translatable')).toBe(true);
    expect(shouldRememberYouTubeFailure('login-required')).toBe(true);
    expect(shouldRememberYouTubeFailure('parse-failed')).toBe(false);
    expect(shouldRememberYouTubeFailure('missing')).toBe(false);
    expect(shouldRememberYouTubeFailure('fetch-failed')).toBe(false);
    expect(shouldRememberYouTubeFailure('empty-track')).toBe(false);
    expect(shouldRememberYouTubeFailure('route-failed')).toBe(false);
  });
});

describe('mergeListTranslations', () => {
  const map = (entries: Record<string, string>) => new Map(Object.entries(entries));

  it('uses the secondary tlang map for a native track gap after AI fails', () => {
    const merged = mergeListTranslations({
      source: 'auto',
      preferAiOverOnDevice: true,
      rows: map({ c: 'device c' }),
      primary: map({ a: 'native a' }),
      primaryIsNative: true,
      fallback: map({ b: 'tlang b' }),
    });
    expect(Object.fromEntries(merged)).toEqual({
      a: 'native a',
      b: 'tlang b',
      c: 'device c',
    });
  });

  it('keeps an already-finished AI row over the fallback map', () => {
    const merged = mergeListTranslations({
      source: 'auto',
      preferAiOverOnDevice: true,
      rows: map({ b: 'ai b' }),
      primary: map({ a: 'native a' }),
      primaryIsNative: true,
      fallback: map({ b: 'tlang b' }),
    });
    expect(merged.get('b')).toBe('ai b');
  });

  it('fetches tlang for a native track gap only after AI cannot serve it', () => {
    const base = {
      source: 'auto' as const,
      preferAiOverOnDevice: true,
      nativeTrack: true,
      fallbackLoaded: false,
      aiRowsDisabled: false,
      activeAiFellBack: false,
      hasUncoveredVisibleRow: true,
    };
    expect(listNeedsTlangForNativeGaps(base)).toBe(false);
    expect(
      listNeedsTlangForNativeGaps({ ...base, aiRowsDisabled: true }),
    ).toBe(true);
    expect(
      listNeedsTlangForNativeGaps({
        ...base,
        aiRowsDisabled: true,
        fallbackLoaded: true,
      }),
    ).toBe(false);
    expect(
      listNeedsTlangForNativeGaps({
        ...base,
        aiRowsDisabled: true,
        nativeTrack: false,
      }),
    ).toBe(false);
    expect(
      listNeedsTlangForNativeGaps({
        ...base,
        aiRowsDisabled: true,
        hasUncoveredVisibleRow: false,
      }),
    ).toBe(false);
    expect(
      listNeedsTlangForNativeGaps({
        ...base,
        aiRowsDisabled: true,
        activeAiFellBack: true,
      }),
    ).toBe(false);
    expect(
      listNeedsTlangForNativeGaps({
        ...base,
        aiRowsDisabled: true,
        preferAiOverOnDevice: false,
      }),
    ).toBe(false);
  });

  it('keeps a successful AI row over a tlang cue', () => {
    const merged = mergeListTranslations({
      source: 'auto',
      preferAiOverOnDevice: true,
      rows: map({ a: 'ai a' }),
      primary: map({ a: 'tlang a' }),
      primaryIsNative: false,
      fallback: null,
    });
    expect(merged.get('a')).toBe('ai a');
  });

  it('keeps v1.20 tlang precedence when the AI preference is off', () => {
    const merged = mergeListTranslations({
      source: 'auto',
      preferAiOverOnDevice: false,
      rows: map({ a: 'device a' }),
      primary: map({ a: 'tlang a' }),
      primaryIsNative: false,
      fallback: null,
    });
    expect(merged.get('a')).toBe('tlang a');
  });

  it('keeps native VI over an AI row', () => {
    const merged = mergeListTranslations({
      source: 'auto',
      preferAiOverOnDevice: true,
      rows: map({ a: 'ai a' }),
      primary: map({ a: 'native a' }),
      primaryIsNative: true,
      fallback: null,
    });
    expect(merged.get('a')).toBe('native a');
  });
});

describe('YouTube translation helpers', () => {
  it('names native VI captions separately from YouTube tlang', () => {
    expect(youtubeProvenanceHint(false)).toContain('có sẵn');
    expect(youtubeProvenanceHint(true)).toContain('tlang=vi');
  });

  it('keys the session cache by video and target language', () => {
    expect(YOUTUBE_TRANSLATION_LANG).toBe('vi');
    expect(youtubeTranslationCacheKey('abc')).toBe('abc:vi');
    expect(youtubeTranslationCacheKey('abc', true)).toBe('abc:vi:native');
  });

  it('retries only transient caption failures', () => {
    expect(shouldRetryYouTubeTranslation('empty-track')).toBe(true);
    expect(shouldRetryYouTubeTranslation('fetch-failed')).toBe(true);
    expect(shouldRetryYouTubeTranslation('not-translatable')).toBe(false);
    expect(shouldRetryYouTubeTranslation('parse-failed')).toBe(false);
  });
});

describe('translationForRange', () => {
  const cues = [
    { startMs: 0, endMs: 2000, text: 'Xin chào' },
    { startMs: 2000, endMs: 5000, text: 'mọi người' },
    { startMs: 5000, endMs: 7000, text: 'Tạm biệt' },
  ];

  it('joins overlapping cues in time order and dedupes text', () => {
    expect(translationForRange(cues, 1500, 4500)).toBe(
      'Xin chào mọi người',
    );
    expect(
      translationForRange(
        [
          { startMs: 0, endMs: 3000, text: 'Xin chào' },
          { startMs: 1000, endMs: 4000, text: 'Xin chào' },
        ],
        500,
        2500,
      ),
    ).toBe('Xin chào');
  });

  it('falls back to the nearest cue within 500ms', () => {
    expect(translationForRange(cues, 7100, 7500)).toBe('Tạm biệt');
    expect(translationForRange(cues, 7600, 9000)).toBeNull();
  });

  it('returns null for empty, invalid or too-far ranges', () => {
    expect(translationForRange([], 0, 1000)).toBeNull();
    expect(translationForRange(cues, 4000, 4000)).toBeNull();
    expect(translationForRange(cues, 2000, 6000)).not.toBeNull();
  });
});

describe('segment translation helpers', () => {
  it('maps every riff to its YouTube cue, skipping misses', () => {
    const segments = [
      { id: 'a', startMs: 0, endMs: 2000, text: 'Hello' },
      { id: 'b', startMs: 2000, endMs: 5000, text: 'everyone' },
      { id: 'c', startMs: 20000, endMs: 22000, text: 'too far' },
    ];
    const cues = [
      { startMs: 0, endMs: 2000, text: 'Xin chào' },
      { startMs: 2000, endMs: 5000, text: 'mọi người' },
    ];

    const translations = segmentTranslationsFromCues(segments, cues);
    expect(translations.get('a')).toBe('Xin chào');
    expect(translations.get('b')).toBe('mọi người');
    expect(translations.has('c')).toBe(false);
  });

  it('shares one on-device cache keyed by normalized text', () => {
    writeOnDeviceTranslation('  hello   world ', 'Xin chào thế giới');
    expect(readOnDeviceTranslation('hello world')).toBe('Xin chào thế giới');
    expect(readOnDeviceTranslation('missing')).toBeUndefined();
  });

  it('queues only visible, untranslated riffs in document order', () => {
    const segments = [
      { id: 'a', text: 'One' },
      { id: 'b', text: 'Two' },
      { id: 'c', text: 'Three' },
      { id: 'd', text: 'Four' },
    ];
    expect(
      orderSegmentTranslationQueue({
        segments,
        activeId: 'a',
        visibleIds: ['d', 'c', 'b'],
        translated: new Set(['c']),
        enqueued: new Set(['d']),
      }),
    ).toEqual([{ id: 'b', text: 'Two' }]);
  });

  it('skips blank riffs and respects the active riff', () => {
    expect(
      orderSegmentTranslationQueue({
        segments: [
          { id: 'a', text: '   ' },
          { id: 'b', text: 'Hello' },
        ],
        activeId: 'b',
        visibleIds: ['a', 'b'],
        translated: new Set(),
        enqueued: new Set(),
      }),
    ).toEqual([]);
  });
});

describe('previousSegmentText', () => {
  const segments = [
    { id: 'a', text: '  First sentence.  ' },
    { id: 'b', text: 'Second sentence.' },
    { id: 'c', text: '   ' },
    { id: 'd', text: 'Fourth sentence.' },
  ];

  it('returns the immediately preceding sentence, trimmed', () => {
    expect(previousSegmentText(segments, 'b')).toBe('First sentence.');
    expect(previousSegmentText(segments, 'd')).toBe('');
  });

  it('returns empty context at the start or for an unknown/missing id', () => {
    expect(previousSegmentText(segments, 'a')).toBe('');
    expect(previousSegmentText(segments, 'missing')).toBe('');
    expect(previousSegmentText(segments, null)).toBe('');
    expect(previousSegmentText([], 'a')).toBe('');
  });
});

describe('nextAiContextTargets', () => {
  const segments = [
    { id: 'a', text: 'First.' },
    { id: 'b', text: 'Second.' },
    { id: 'c', text: '   ' },
    { id: 'd', text: 'Fourth.' },
    { id: 'e', text: 'Fifth.' },
    { id: 'f', text: 'Sixth.' },
  ];

  it('returns the next three non-empty sentences with active-to-target context', () => {
    expect(nextAiContextTargets(segments, 'a')).toEqual([
      { id: 'b', text: 'Second.', context: 'First.' },
      { id: 'd', text: 'Fourth.', context: 'Second.' },
      { id: 'e', text: 'Fifth.', context: 'Fourth.' },
    ]);
  });

  it('returns fewer rows near the end and nothing for unknown/missing ids', () => {
    expect(nextAiContextTargets(segments, 'e').map((item) => item.id)).toEqual([
      'f',
    ]);
    expect(nextAiContextTargets(segments, 'f')).toEqual([]);
    expect(nextAiContextTargets(segments, 'missing')).toEqual([]);
    expect(nextAiContextTargets(segments, null)).toEqual([]);
    expect(nextAiContextTargets([], 'a')).toEqual([]);
  });

  it('honours the requested count and keeps empty active context empty', () => {
    expect(nextAiContextTargets(segments, 'a', 1)).toHaveLength(1);
    expect(nextAiContextTargets(segments, 'a', 0)).toEqual([]);
    expect(nextAiContextTargets(segments, 'a', -1)).toEqual([]);
    expect(nextAiContextTargets(segments, 'c')[0]?.context).toBe('');
  });

  it('skips visible, translated and enqueued rows without losing context', () => {
    expect(
      nextAiContextTargets(segments, 'a', 3, new Set(['b', 'd'])),
    ).toEqual([
      { id: 'e', text: 'Fifth.', context: 'Fourth.' },
      { id: 'f', text: 'Sixth.', context: 'Fifth.' },
    ]);
  });
});

describe('translationStatusCopy', () => {
  it('labels the actual source when ready', () => {
    expect(translationStatusCopy('ready', 'on-device')).toMatchObject({
      label: 'On-device',
    });
    expect(translationStatusCopy('ready', 'youtube')).toMatchObject({
      label: 'YouTube',
    });
  });

  it('shows the YouTube fetch and failure copy', () => {
    expect(translationStatusCopy('checking', 'youtube').hint).toContain(
      'YouTube',
    );
    expect(
      translationStatusCopy('not-translatable', 'youtube'),
    ).toMatchObject({ label: 'Không có bản dịch', action: 'retry' });
    expect(
      translationStatusCopy('error', 'youtube', {
        failureReason: 'fetch-failed',
      }).hint,
    ).toContain('Không tải được');
    expect(translationStatusCopy('missing', 'youtube').action).toBeNull();
  });

  it('keeps on-device download copy', () => {
    expect(translationStatusCopy('downloadable', 'on-device')).toMatchObject({
      action: 'download',
    });
    expect(
      translationStatusCopy('downloading', 'on-device', { progress: 0.5 })
        .label,
    ).toBe('Đang tải 50%');
  });

  it('shows the AI translating state without starting a fallback', () => {
    expect(translationStatusCopy('checking', 'ai')).toEqual({
      label: 'AI',
      hint: 'Đang dịch bằng AI…',
      action: null,
    });
    expect(
      translationStatusCopy('checking', 'ai', { aiLabel: 'Provider X' }).hint,
    ).toBe('Đang dịch bằng Provider X…');
    expect(translationStatusCopy('ready', 'ai')).toEqual({
      label: 'AI',
      hint: null,
      action: null,
    });
  });

  it('keeps AI errors specific and retryable', () => {
    expect(
      translationStatusCopy('error', 'ai', {
        failureReason: 'unauthorized',
        aiHint: 'API key không hợp lệ hoặc đã bị thu hồi.',
      }),
    ).toEqual({
      label: 'Lỗi dịch',
      hint: 'API key không hợp lệ hoặc đã bị thu hồi.',
      action: 'retry',
    });
    expect(translationStatusCopy('error', 'ai').hint).toContain('AI');
  });
});

describe('youtubeTranslationHint', () => {
  it('explains missing translations and retryable failures', () => {
    expect(youtubeTranslationHint('not-translatable')).toContain(
      'không có bản dịch tiếng Việt',
    );
    expect(youtubeTranslationHint('fetch-failed')).toContain('Không tải được');
    expect(youtubeTranslationHint('missing')).toContain('Không tìm thấy');
    expect(youtubeTranslationHint('no-video')).toContain('Không lấy được');
  });
});

describe('createTranslatorClient', () => {
  it('reports availability for the English to Vietnamese pair', async () => {
    const port = fakePort({ availability: vi.fn(async () => 'downloadable' as const) });
    const client = createTranslatorClient(port);

    await expect(client.availability()).resolves.toBe('downloadable');
    expect(port.availability).toHaveBeenCalledWith(OPTIONS);
  });

  it('creates once, reports progress, and reuses the translator', async () => {
    let progressListener: ((event: { loaded: number }) => void) | null = null;
    const create = vi.fn(async (options: TranslatorCreateOptions) => {
      options.monitor?.({
        addEventListener: (_type, listener) => {
          progressListener = listener;
        },
      });
      progressListener?.({ loaded: 0.25 });
      return { translate: vi.fn(async (text: string) => `vi:${text}`) };
    });
    const port = fakePort({ create: create as TranslatorPort['create'] });
    const client = createTranslatorClient(port);
    const onProgress = vi.fn();

    await client.ensure(onProgress);
    await client.ensure(onProgress);

    expect(create).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenCalledWith(0.25);
    await expect(client.translate('hello')).resolves.toBe('vi:hello');
  });

  it('clears a failed create so a retry can try again', async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error('activation required'))
      .mockResolvedValueOnce({ translate: async (text: string) => `vi:${text}` });
    const client = createTranslatorClient(
      fakePort({ create: create as TranslatorPort['create'] }),
    );

    await expect(client.ensure()).rejects.toThrow('activation required');
    await expect(client.translate('hello')).resolves.toBe('vi:hello');
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('resets and destroys the translator after a translate failure', async () => {
    const destroy = vi.fn();
    const translate = vi
      .fn()
      .mockRejectedValueOnce(new Error('model crashed'))
      .mockResolvedValueOnce('vi:hello');
    const create = vi.fn(async () => ({ destroy, translate }));
    const client = createTranslatorClient(
      fakePort({ create: create as TranslatorPort['create'] }),
    );

    await expect(client.translate('hello')).rejects.toThrow('model crashed');
    expect(destroy).toHaveBeenCalledTimes(1);

    await expect(client.translate('hello')).resolves.toBe('vi:hello');
    expect(create).toHaveBeenCalledTimes(2);
  });
});
