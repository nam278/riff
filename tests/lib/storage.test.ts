import { describe, expect, it } from 'vitest';

import {
  AI_TRANSLATION_TTL_MS,
  DEFAULT_SETTINGS,
  INDEX_KEY,
  MAX_AI_TRANSLATION_ENTRIES,
  MAX_AI_TRANSLATION_VIDEOS,
  MAX_VIDEOS,
  StorageQuotaError,
  StorageReadError,
  StorageValidationError,
  TRANSCRIPT_TTL_MS,
  aiKey,
  aiTranslationKey,
  createDefaultIndex,
  createRiffStorage,
  getRiffStorage,
  isAiKeyStorageKey,
  isTranscriptFresh,
  progressKey,
  segmentId,
  videoKey,
  type AiTranslationEntry,
  type Index,
  type Progress,
  type StorageAreaLike,
  type TranscriptRecord,
  type VideoRecord,
} from '@/lib/storage';
import {
  DEFAULT_IN_PAGE_PANEL_WIDTH,
  IN_PAGE_PANEL_WIDTH_MAX,
  IN_PAGE_PANEL_WIDTH_MIN,
} from '@/lib/in-page-panel';
import {
  DEFAULT_PAGE_SUBTITLE_STYLE,
  type PageSubtitleStyle,
} from '@/lib/page-subtitle-style';
import { PARSER_VERSION, mergeCuesIntoSegments } from '@/lib/youtube';

const VIDEO_A = 'aaaaaaaaaaa';
const VIDEO_B = 'bbbbbbbbbbb';
const VIDEO_C = 'ccccccccccc';
const NOW = Date.UTC(2026, 11, 1);
const DAY = 24 * 60 * 60 * 1000;

type MemoryArea = StorageAreaLike & {
  data: Map<string, unknown>;
  setCalls: string[][];
  accessLevelCalls: Array<{ accessLevel: string }>;
  stats: { activeSets: number; maxConcurrentSets: number };
  failNextSetWithQuota: boolean;
};

type MemoryAreaOptions = {
  bytesInUse?: boolean;
  accessLevel?: boolean;
  delayMs?: number;
};

function storedBytes(data: Map<string, unknown>): number {
  const encoder = new TextEncoder();
  let total = 0;
  for (const [key, value] of data) {
    total += encoder.encode(key).length + encoder.encode(JSON.stringify(value)).length;
  }
  return total;
}

function createMemoryArea(options: MemoryAreaOptions = {}): MemoryArea {
  const data = new Map<string, unknown>();
  const setCalls: string[][] = [];
  const accessLevelCalls: Array<{ accessLevel: string }> = [];
  const stats = { activeSets: 0, maxConcurrentSets: 0 };
  const delayMs = options.delayMs ?? 0;

  const area = {
    data,
    setCalls,
    accessLevelCalls,
    stats,
    failNextSetWithQuota: false,
    get: async (keys?: string | string[] | null) => {
      if (keys === null || keys === undefined) {
        return Object.fromEntries(data);
      }
      const list = typeof keys === 'string' ? [keys] : keys;
      return Object.fromEntries(
        list.filter((key) => data.has(key)).map((key) => [key, data.get(key)]),
      );
    },
    set: async (items: Record<string, unknown>) => {
      stats.activeSets += 1;
      stats.maxConcurrentSets = Math.max(stats.maxConcurrentSets, stats.activeSets);
      setCalls.push(Object.keys(items));
      try {
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        } else {
          await Promise.resolve();
        }
        if (area.failNextSetWithQuota) {
          area.failNextSetWithQuota = false;
          throw new Error('QUOTA_BYTES quota exceeded');
        }
        const next = new Map(data);
        for (const [key, value] of Object.entries(items)) {
          next.set(key, value);
        }
        data.clear();
        for (const [key, value] of next) {
          data.set(key, value);
        }
      } finally {
        stats.activeSets -= 1;
      }
    },
    remove: async (keys: string | string[]) => {
      const list = typeof keys === 'string' ? [keys] : keys;
      for (const key of list) {
        data.delete(key);
      }
    },
  } as MemoryArea;

  if (options.bytesInUse !== false) {
    area.getBytesInUse = async (keys?: string | string[] | null) => {
      if (keys === null || keys === undefined) {
        return storedBytes(data);
      }
      const list = typeof keys === 'string' ? [keys] : keys;
      const encoder = new TextEncoder();
      let total = 0;
      for (const key of list) {
        if (data.has(key)) {
          total +=
            encoder.encode(key).length +
            encoder.encode(JSON.stringify(data.get(key))).length;
        }
      }
      return total;
    };
  }

  if (options.accessLevel !== false) {
    area.setAccessLevel = async (access: { accessLevel: string }) => {
      accessLevelCalls.push(access);
    };
  }

  return area;
}

function transcript(overrides: Partial<TranscriptRecord> = {}): TranscriptRecord {
  return {
    segments: [
      { id: 'seg_0', startMs: 0, endMs: 2000, text: 'Hello there.' },
      { id: 'seg_2000', startMs: 2000, endMs: 4500, text: 'Learning English.' },
    ],
    track: 'manual',
    format: 'srv3',
    lang: 'en',
    fetchedAt: NOW,
    parserVersion: PARSER_VERSION,
    ...overrides,
  };
}

function video(videoId: string, overrides: Partial<VideoRecord> = {}): VideoRecord {
  return {
    videoId,
    title: `Video ${videoId}`,
    channel: 'Riff Test',
    durationMs: 90_000,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    transcript: transcript(),
    ...overrides,
  };
}

function progress(overrides: Partial<Progress> = {}): Progress {
  return {
    activeSegmentId: 'seg_0',
    loopMarks: [],
    riffState: {
      seg_0: {
        status: 'new',
        repeats: 3,
        attempts: 0,
        goodCount: 0,
        lastAt: NOW,
      },
    },
    lastOpenedAt: NOW,
    ...overrides,
  };
}

describe('storage keys and segment ids', () => {
  it('splits video, progress, and index keys', () => {
    expect(videoKey(VIDEO_A)).toBe(`video:${VIDEO_A}`);
    expect(progressKey(VIDEO_A)).toBe(`progress:${VIDEO_A}`);
    expect(aiTranslationKey(VIDEO_A)).toBe(`ai-translation:${VIDEO_A}`);
    expect(INDEX_KEY).toBe('index');
  });

  it('derives a stable segment id from startMs, never a position index', () => {
    expect(segmentId(0)).toBe('seg_0');
    expect(segmentId(2500)).toBe('seg_2500');

    const cues = [{ startMs: 2500, endMs: 4000, text: 'Same riff.' }];
    const parsedOnce = mergeCuesIntoSegments(cues);
    const parsedAgain = mergeCuesIntoSegments(cues);
    expect(parsedOnce).toEqual(parsedAgain);
    expect(parsedOnce[0]?.id).toBe('seg_2500');
  });
});

describe('createRiffStorage', () => {
  it('stores video, progress, and index under separate keys', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { now: () => NOW });

    await storage.saveIndex(createDefaultIndex());
    await storage.putVideo(video(VIDEO_A));
    storage.enqueueProgress(VIDEO_A, progress());
    await storage.flush();

    expect([...area.data.keys()].sort()).toEqual(
      [INDEX_KEY, progressKey(VIDEO_A), videoKey(VIDEO_A)].sort(),
    );
    expect(area.data.has('videos')).toBe(false);
    expect((area.data.get(INDEX_KEY) as Index).videoIds).toEqual([VIDEO_A]);

    expect(await storage.getVideo(VIDEO_A)).toEqual(video(VIDEO_A));
    expect(await storage.getProgress(VIDEO_A)).toEqual(progress());
    expect(await storage.getVideo(VIDEO_B)).toBeNull();
    expect(await storage.getProgress(VIDEO_B)).toBeNull();
  });

  it('creates a default index when storage is empty', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    expect(await storage.getIndex()).toEqual({
      version: 1,
      videoIds: [],
      settings: { ...DEFAULT_SETTINGS },
    });
  });

  it('returns fresh nested style defaults instead of aliasing the constant', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.pageSubtitleStyle;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });
    const storage = createRiffStorage(area);

    const first = await storage.getIndex();
    const second = await storage.getIndex();

    expect(first.settings.pageSubtitleStyle).not.toBe(
      DEFAULT_PAGE_SUBTITLE_STYLE,
    );
    expect(first.settings.pageSubtitleStyle).not.toBe(
      second.settings.pageSubtitleStyle,
    );
    expect(first.settings.pageSubtitleStyle.en).not.toBe(
      second.settings.pageSubtitleStyle.en,
    );

    first.settings.pageSubtitleStyle.en.fontWeight = 900;
    first.settings.pageSubtitleStyle.background.mode = 'custom';
    expect(DEFAULT_PAGE_SUBTITLE_STYLE.en.fontWeight).toBe(500);
    expect(DEFAULT_PAGE_SUBTITLE_STYLE.background.mode).toBe('auto');
    expect((await storage.getIndex()).settings.pageSubtitleStyle).toEqual(
      DEFAULT_PAGE_SUBTITLE_STYLE,
    );
  });

  it('accepts only segment ids derived from startMs', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.putVideo(video(VIDEO_A));
    const stored = await storage.getVideo(VIDEO_A);
    expect(stored?.transcript.segments.map((segment) => segment.id)).toEqual([
      'seg_0',
      'seg_2000',
    ]);

    await expect(
      storage.putVideo(
        video(VIDEO_B, {
          transcript: transcript({
            segments: [{ id: 'seg_1', startMs: 2000, endMs: 4000, text: 'Wrong id.' }],
          }),
        }),
      ),
    ).rejects.toBeInstanceOf(StorageValidationError);
  });

  it('rejects a video record with no transcript segments', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await expect(
      storage.putVideo(
        video(VIDEO_A, { transcript: transcript({ segments: [] }) }),
      ),
    ).rejects.toBeInstanceOf(StorageValidationError);
    expect(area.data.has(videoKey(VIDEO_A))).toBe(false);
  });

  it('rejects extra fields such as recorded audio', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await expect(
      storage.putVideo({
        ...video(VIDEO_A),
        audioUrl: 'blob:riff/take-1',
      } as unknown as VideoRecord),
    ).rejects.toBeInstanceOf(StorageValidationError);
    await expect(
      storage.putVideo({
        ...video(VIDEO_A),
        transcript: { ...transcript(), blob: 'data:audio/webm;base64,AAAA' },
      } as unknown as VideoRecord),
    ).rejects.toBeInstanceOf(StorageValidationError);
    expect(area.data.has(videoKey(VIDEO_A))).toBe(false);
  });

  it('fails closed on invalid persisted payloads', async () => {
    const area = createMemoryArea();
    area.data.set(videoKey(VIDEO_A), { videoId: VIDEO_A, title: 42 });
    area.data.set(progressKey(VIDEO_A), {
      ...progress(),
      riffState: { seg_0: { status: 'bad' } },
    });

    const storage = createRiffStorage(area);

    expect(await storage.getVideo(VIDEO_A)).toBeNull();
    expect(await storage.getProgress(VIDEO_A)).toBeNull();
    expect(area.data.has(videoKey(VIDEO_A))).toBe(false);
    expect(area.data.has(progressKey(VIDEO_A))).toBe(false);
  });

  it('distinguishes a failed read from a missing record', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    await storage.putVideo(video(VIDEO_A));
    storage.enqueueProgress(VIDEO_A, progress());
    await storage.flush();

    const originalGet = area.get;
    area.get = async (keys?: string | string[] | null) => {
      if (keys === videoKey(VIDEO_A) || keys === progressKey(VIDEO_A)) {
        throw new Error('transient storage failure');
      }
      return originalGet(keys);
    };

    await expect(storage.getVideo(VIDEO_A)).rejects.toBeInstanceOf(StorageReadError);
    await expect(storage.getProgress(VIDEO_A)).rejects.toBeInstanceOf(StorageReadError);
    expect(area.data.has(videoKey(VIDEO_A))).toBe(true);
    expect(area.data.has(progressKey(VIDEO_A))).toBe(true);
    expect(await storage.getVideo(VIDEO_B)).toBeNull();
    expect(await storage.getProgress(VIDEO_B)).toBeNull();
  });

  it('sets trusted-context access once when the area supports it', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.getIndex();
    await storage.getIndex();

    expect(area.accessLevelCalls).toEqual([{ accessLevel: 'TRUSTED_CONTEXTS' }]);
  });

  it('works when the area has no setAccessLevel or getBytesInUse', async () => {
    const area = createMemoryArea({ accessLevel: false, bytesInUse: false });
    const storage = createRiffStorage(area);

    await storage.putVideo(video(VIDEO_A));
    storage.enqueueProgress(VIDEO_A, progress());
    await storage.flush();

    expect(await storage.getVideo(VIDEO_A)).toEqual(video(VIDEO_A));
    expect(await storage.getBytesInUse()).toBeGreaterThan(0);
  });

  it('reports stored bytes through getBytesInUse', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.putVideo(video(VIDEO_A));
    storage.enqueueProgress(VIDEO_A, progress());
    await storage.flush();

    expect(await storage.getBytesInUse()).toBe(storedBytes(area.data));
  });

  it('measures fallback bytes as UTF-8, not UTF-16 code units', async () => {
    const area = createMemoryArea({ bytesInUse: false });
    const storage = createRiffStorage(area);

    storage.enqueueProgress(
      VIDEO_A,
      progress({
        loopMarks: [{ id: 'mark_1', startMs: 0, endMs: 2000, label: 'Nhắc lại' }],
      }),
    );
    await storage.flush();
    expect(await storage.getBytesInUse()).toBe(storedBytes(area.data));
  });

  it('returns null instead of zero when storage cannot be measured', async () => {
    const area = createMemoryArea({ bytesInUse: false });
    area.get = async () => {
      throw new Error('storage unavailable');
    };
    const storage = createRiffStorage(area);

    expect(await storage.getBytesInUse()).toBeNull();
  });

  it('queues only validated progress writes', () => {
    const storage = createRiffStorage(createMemoryArea());

    expect(() => storage.enqueueProgress('short', progress())).toThrow(
      StorageValidationError,
    );
    expect(() =>
      storage.enqueueProgress(
        VIDEO_A,
        { ...progress(), activeSegmentId: 7 } as unknown as Progress,
      ),
    ).toThrow(StorageValidationError);
  });

  it('re-queues a failed batch so the next flush retries it', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    storage.enqueueProgress(VIDEO_A, progress());
    area.failNextSetWithQuota = true;

    await expect(storage.flush()).rejects.toThrow(/QUOTA_BYTES/);
    expect(area.data.has(progressKey(VIDEO_A))).toBe(false);

    expect(await storage.flush()).toEqual({ dropped: [] });
    expect(area.data.get(progressKey(VIDEO_A))).toEqual(progress());
  });

  it('coalesces repeated queued writes to the same key', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    const first = progress({ lastOpenedAt: NOW - DAY });
    const second = progress({ lastOpenedAt: NOW });

    storage.enqueueProgress(VIDEO_A, first);
    storage.enqueueProgress(VIDEO_A, second);
    await storage.flush();

    expect(area.data.get(progressKey(VIDEO_A))).toEqual(second);
    expect(area.setCalls.filter((keys) => keys.includes(progressKey(VIDEO_A)))).toHaveLength(1);
  });
});

describe('index migration', () => {
  it('rebuilds an old index from video keys and lastOpenedAt', async () => {
    const area = createMemoryArea();
    area.data.set(INDEX_KEY, {
      version: 0,
      videoIds: ['zzzzzzzzzzz'],
      settings: { ...DEFAULT_SETTINGS, uiLang: 'en' },
    });
    area.data.set(videoKey(VIDEO_A), video(VIDEO_A));
    area.data.set(videoKey(VIDEO_B), video(VIDEO_B));
    area.data.set(videoKey('short'), video('short'));
    area.data.set(progressKey(VIDEO_A), progress({ lastOpenedAt: NOW - DAY }));
    area.data.set(progressKey(VIDEO_B), progress({ lastOpenedAt: NOW }));

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index).toEqual({
      version: 1,
      videoIds: [VIDEO_B, VIDEO_A],
      settings: { ...DEFAULT_SETTINGS, uiLang: 'en' },
    });
    expect(area.data.get(INDEX_KEY)).toEqual(index);
  });

  it('defaults the theme for indexes written before the setting existed', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.theme;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('defaults translation off for indexes written before the setting existed', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.translationEnabled;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.translationEnabled).toBe(false);
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('persists the theme setting', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    await storage.saveIndex({
      ...index,
      settings: { ...index.settings, theme: 'dark' },
    });

    expect((await storage.getIndex()).settings.theme).toBe('dark');
  });

  it('defaults the visual skin and page lookup for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.themeStyle;
    delete legacySettings.lookupPage;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.themeStyle).toBe('comic');
    expect(index.settings.lookupPage).toBe(true);
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('persists the visual skin', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    await storage.saveIndex({
      ...index,
      settings: { ...index.settings, themeStyle: 'cassette' },
    });

    expect((await storage.getIndex()).settings.themeStyle).toBe('cassette');
  });

  it('migrates the retired Gọn skin to Studio', async () => {
    const area = createMemoryArea();
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: { ...DEFAULT_SETTINGS, themeStyle: 'minimal' },
    });

    const index = await createRiffStorage(area).getIndex();

    expect(index.settings.themeStyle).toBe('studio');
  });

  it('defaults the translation source to auto for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.translationSource;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.translationSource).toBe('auto');
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('defaults the native VI preference on for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.preferVietnameseCaptions;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.preferVietnameseCaptions).toBe(true);
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('persists the native VI preference', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({ preferVietnameseCaptions: false });

    expect(
      (await storage.getIndex()).settings.preferVietnameseCaptions,
    ).toBe(false);
  });

  it('defaults the auto AI preference off for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.preferAiOverOnDevice;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.preferAiOverOnDevice).toBe(false);
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('persists the auto AI preference', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({ preferAiOverOnDevice: true });

    expect(
      (await storage.getIndex()).settings.preferAiOverOnDevice,
    ).toBe(true);
  });

  it('persists the translation toggle and source', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({
      translationEnabled: true,
      translationSource: 'youtube',
    });

    const settings = (await storage.getIndex()).settings;
    expect(settings.translationEnabled).toBe(true);
    expect(settings.translationSource).toBe('youtube');
  });

  it('persists the shared AI provider, model and effort', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({
      aiProvider: 'opencode-go',
      aiModel: 'deepseek-v4-pro',
      aiEffort: 'high',
    });

    const settings = (await storage.getIndex()).settings;
    expect(settings.aiProvider).toBe('opencode-go');
    expect(settings.aiModel).toBe('deepseek-v4-pro');
    expect(settings.aiEffort).toBe('high');
  });

  it('defaults the shared AI provider, model and effort for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.aiProvider;
    delete legacySettings.aiModel;
    delete legacySettings.aiEffort;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.aiProvider).toBe('opencode-go');
    expect(index.settings.aiModel).toBe('deepseek-v4.1-flash');
    expect(index.settings.aiEffort).toBe('low');
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('persists the manual AI base URL in settings', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    expect((await storage.getIndex()).settings.aiManualBaseUrl).toBe('');

    await storage.updateSettings({
      aiManualBaseUrl: 'https://api.example.com/v1',
    });

    await expect(storage.getIndex()).resolves.toMatchObject({
      settings: { aiManualBaseUrl: 'https://api.example.com/v1' },
    });
  });

  it('stores the AI key per provider outside the index', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.setAiKey('opencode-go', '  sk-test  ');
    await expect(storage.getAiKey('opencode-go')).resolves.toBe('sk-test');
    await expect(storage.getAiKey('other')).resolves.toBeNull();
    expect(area.data.get(aiKey('opencode-go'))).toBe('sk-test');
    expect(isAiKeyStorageKey(aiKey('manual'))).toBe(true);
    expect(isAiKeyStorageKey(INDEX_KEY)).toBe(false);
    expect((await storage.getIndex()).settings).not.toHaveProperty('aiKey');

    await storage.setAiKey('opencode-go', '   ');
    await expect(storage.getAiKey('opencode-go')).resolves.toBeNull();
    expect(area.data.has(aiKey('opencode-go'))).toBe(false);
  });

  it('reports a failed AI key read instead of pretending the key is missing', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    const originalGet = area.get;

    area.get = async (keys?: string | string[] | null) => {
      if (keys === aiKey('opencode-go')) {
        throw new Error('transient storage failure');
      }
      return originalGet(keys);
    };

    await expect(storage.getAiKey('opencode-go')).rejects.toBeInstanceOf(
      StorageReadError,
    );
  });

  it('defaults practice mode to watch for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.practiceMode;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.practiceMode).toBe('watch');
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('persists every practice mode and rejects an unknown mode', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({ practiceMode: 'practice' });
    expect((await storage.getIndex()).settings.practiceMode).toBe('practice');

    await storage.updateSettings({ practiceMode: 'dictation' });
    expect((await storage.getIndex()).settings.practiceMode).toBe('dictation');

    await expect(
      storage.updateSettings({
        practiceMode: 'shadow' as never,
      }),
    ).rejects.toBeInstanceOf(StorageValidationError);
    expect((await storage.getIndex()).settings.practiceMode).toBe('dictation');
  });

  it('keeps dictation results out of progress', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    expect(() =>
      storage.enqueueProgress(VIDEO_A, {
        ...progress(),
        dictation: { entries: {}, currentSegmentId: 'seg_0' },
      } as unknown as Progress),
    ).toThrow(StorageValidationError);
    await storage.flush();

    expect(area.data.has(progressKey(VIDEO_A))).toBe(false);
  });

  it('defaults watch auto-scroll on for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.autoScroll;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.autoScroll).toBe(true);
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('persists watch auto-scroll and rejects a non-boolean', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({ autoScroll: false });
    expect((await storage.getIndex()).settings.autoScroll).toBe(false);

    await expect(
      storage.updateSettings({
        autoScroll: 'yes' as never,
      }),
    ).rejects.toBeInstanceOf(StorageValidationError);
    expect((await storage.getIndex()).settings.autoScroll).toBe(false);
  });

  it('defaults the page subtitle bar on, below the video, for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.pageSubtitle;
    delete legacySettings.pageSubtitleInVideo;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.pageSubtitle).toBe(true);
    expect(index.settings.pageSubtitleInVideo).toBe(false);
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('keeps an explicit in-video placement from a v1.16 index', async () => {
    const area = createMemoryArea();
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: {
        ...DEFAULT_SETTINGS,
        pageSubtitleInVideo: true,
      },
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.pageSubtitleInVideo).toBe(true);
  });

  it('persists the page subtitle placement toggle and rejects a non-boolean', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({ pageSubtitleInVideo: true });
    expect((await storage.getIndex()).settings.pageSubtitleInVideo).toBe(true);

    await expect(
      storage.updateSettings({
        pageSubtitleInVideo: 'yes' as never,
      }),
    ).rejects.toBeInstanceOf(StorageValidationError);
    expect((await storage.getIndex()).settings.pageSubtitleInVideo).toBe(true);
  });

  it('persists the page subtitle toggle and rejects a non-boolean', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({ pageSubtitle: false });
    expect((await storage.getIndex()).settings.pageSubtitle).toBe(false);

    await expect(
      storage.updateSettings({
        pageSubtitle: 'yes' as never,
      }),
    ).rejects.toBeInstanceOf(StorageValidationError);
    expect((await storage.getIndex()).settings.pageSubtitle).toBe(false);
  });

  it('defaults the page subtitle style for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.pageSubtitleStyle;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.pageSubtitleStyle).toEqual(
      DEFAULT_PAGE_SUBTITLE_STYLE,
    );
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('fills partial nested page subtitle styles with defaults', async () => {
    const area = createMemoryArea();
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: {
        ...DEFAULT_SETTINGS,
        pageSubtitleStyle: {
          en: { fontWeight: 700, sizePercent: 120 },
          vi: { fontFamily: 'nunito' },
          background: { mode: 'custom' },
        },
      },
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings.pageSubtitleStyle).toEqual({
      en: {
        ...DEFAULT_PAGE_SUBTITLE_STYLE.en,
        fontWeight: 700,
        sizePercent: 120,
      },
      vi: {
        ...DEFAULT_PAGE_SUBTITLE_STYLE.vi,
        fontFamily: 'nunito',
        fontWeight: 400,
      },
      background: {
        ...DEFAULT_PAGE_SUBTITLE_STYLE.background,
        mode: 'custom',
      },
    });
  });

  it('persists a custom page subtitle style', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    const custom: PageSubtitleStyle = {
      en: {
        fontFamily: 'bangers',
        fontWeight: 400,
        italic: true,
        color: '#ffcc00',
        sizePercent: 140,
        shadow: 20,
        edge: 'outline',
      },
      vi: {
        fontFamily: 'serif',
        fontWeight: 600,
        italic: false,
        color: 'auto',
        sizePercent: 90,
        shadow: 'auto',
        edge: 'auto',
      },
      background: { mode: 'custom', color: '#112233', opacity: 75 },
    };

    await storage.updateSettings({ pageSubtitleStyle: custom });
    expect((await storage.getIndex()).settings.pageSubtitleStyle).toEqual(
      custom,
    );

    const reloaded = createRiffStorage(area);
    expect((await reloaded.getIndex()).settings.pageSubtitleStyle).toEqual(
      custom,
    );
  });

  it('rejects invalid page subtitle styles and keeps unrelated settings', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    await storage.updateSettings({ uiLang: 'en' });

    const invalidPatches: Array<Record<string, unknown>> = [
      { en: { fontFamily: 'comic' } },
      { en: { fontWeight: 250 } },
      { en: { color: 'red' } },
      { en: { sizePercent: 200 } },
      { en: { edge: 'neon' } },
      { vi: { shadow: 101 } },
      { background: { mode: 'off' } },
      { background: { color: '#12345' } },
      { background: { opacity: 101 } },
    ];

    for (const patch of invalidPatches) {
      await expect(
        storage.updateSettings({
          pageSubtitleStyle: {
            ...DEFAULT_PAGE_SUBTITLE_STYLE,
            ...patch,
          } as never,
        }),
      ).rejects.toBeInstanceOf(StorageValidationError);
    }

    const index = await storage.getIndex();
    expect(index.settings.uiLang).toBe('en');
    expect(index.settings.pageSubtitleStyle).toEqual(
      DEFAULT_PAGE_SUBTITLE_STYLE,
    );
  });

  it('keeps the page subtitle style global, never per video', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    await storage.putVideo(video(VIDEO_A));
    storage.enqueueProgress(VIDEO_A, progress());
    await storage.flush();

    const storedVideo = area.data.get(videoKey(VIDEO_A)) as Record<
      string,
      unknown
    >;
    const storedProgress = area.data.get(progressKey(VIDEO_A)) as Record<
      string,
      unknown
    >;
    expect(storedVideo).not.toHaveProperty('pageSubtitleStyle');
    expect(storedProgress).not.toHaveProperty('pageSubtitleStyle');
    expect((await storage.getIndex()).settings.pageSubtitleStyle).toEqual(
      DEFAULT_PAGE_SUBTITLE_STYLE,
    );
  });

  it('defaults lookup settings for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.lookupEnabled;
    delete legacySettings.lookupSelection;
    delete legacySettings.lookupDoubleClick;
    delete legacySettings.lookupAutoOpen;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.settings).toMatchObject({
      lookupEnabled: true,
      lookupSelection: true,
      lookupDoubleClick: true,
      lookupAutoOpen: true,
    });
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('persists lookup settings and rejects non-booleans', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({
      lookupEnabled: false,
      lookupSelection: false,
      lookupDoubleClick: true,
      lookupAutoOpen: false,
    });

    const settings = (await storage.getIndex()).settings;
    expect(settings.lookupEnabled).toBe(false);
    expect(settings.lookupSelection).toBe(false);
    expect(settings.lookupDoubleClick).toBe(true);
    expect(settings.lookupAutoOpen).toBe(false);

    await expect(
      storage.updateSettings({ lookupEnabled: 'yes' as never }),
    ).rejects.toBeInstanceOf(StorageValidationError);
    expect((await storage.getIndex()).settings.lookupEnabled).toBe(false);
  });

  it('defaults /btw off for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.aiBtwEnabled;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const index = await createRiffStorage(area).getIndex();

    expect(index.settings.aiBtwEnabled).toBe(false);
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('persists /btw and rejects a non-boolean', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({ aiBtwEnabled: true });
    expect((await storage.getIndex()).settings.aiBtwEnabled).toBe(true);

    await expect(
      storage.updateSettings({ aiBtwEnabled: 'yes' as never }),
    ).rejects.toBeInstanceOf(StorageValidationError);
    expect((await storage.getIndex()).settings.aiBtwEnabled).toBe(true);
  });

  it('defaults the /btw system prompt for older indexes and round-trips it', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.aiBtwSystemPrompt;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const storage = createRiffStorage(area);
    expect((await storage.getIndex()).settings.aiBtwSystemPrompt).toBe('');

    await storage.updateSettings({
      aiBtwSystemPrompt: 'Chỉ trả lời bằng tiếng Anh.',
    });
    expect((await storage.getIndex()).settings.aiBtwSystemPrompt).toBe(
      'Chỉ trả lời bằng tiếng Anh.',
    );

    await storage.updateSettings({ aiBtwSystemPrompt: '' });
    expect((await storage.getIndex()).settings.aiBtwSystemPrompt).toBe('');
  });

  it('defaults the panel surface and width for older indexes', async () => {
    const area = createMemoryArea();
    const legacySettings: Record<string, unknown> = {
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
    };
    delete legacySettings.panelSurface;
    delete legacySettings.inPagePanelWidth;
    area.data.set(INDEX_KEY, {
      version: 1,
      videoIds: [],
      settings: legacySettings,
    });

    const index = await createRiffStorage(area).getIndex();

    expect(index.settings.panelSurface).toBe('side');
    expect(index.settings.inPagePanelWidth).toBe(DEFAULT_IN_PAGE_PANEL_WIDTH);
    expect(index.settings).toEqual({ ...DEFAULT_SETTINGS, uiLang: 'en' });
  });

  it('resets a corrupt index safely when there are no videos', async () => {
    const area = createMemoryArea();
    area.data.set(INDEX_KEY, 'not-an-index');

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index).toEqual(createDefaultIndex());
    expect(area.data.get(INDEX_KEY)).toEqual(index);
  });

  it('filters corrupt video records out of the rebuilt index', async () => {
    const area = createMemoryArea();
    area.data.set(videoKey(VIDEO_A), video(VIDEO_A));
    area.data.set(videoKey(VIDEO_B), { videoId: VIDEO_B, transcript: [] });
    area.data.set(progressKey(VIDEO_A), progress({ lastOpenedAt: NOW }));

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.videoIds).toEqual([VIDEO_A]);
  });

  it('deletes invalid, legacy, and mismatched video records during rebuild', async () => {
    const area = createMemoryArea();
    area.data.set(INDEX_KEY, { version: 0, videoIds: [] });
    area.data.set(videoKey(VIDEO_A), video(VIDEO_A));
    area.data.set(videoKey('short'), video('short'));
    // Schema-valid record stored under the wrong key: unusable as VIDEO_B.
    area.data.set(videoKey(VIDEO_B), video(VIDEO_C));
    area.data.set(videoKey(VIDEO_C), { ...video(VIDEO_C), title: 42 });
    area.data.set(progressKey(VIDEO_A), progress({ lastOpenedAt: NOW }));

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.videoIds).toEqual([VIDEO_A]);
    expect([...area.data.keys()].filter((key) => key.startsWith('video:'))).toEqual([
      videoKey(VIDEO_A),
    ]);
  });

  it('does not persist a rebuild when the index read failed transiently', async () => {
    const area = createMemoryArea();
    const oldIndex = { version: 0, videoIds: [] };
    area.data.set(INDEX_KEY, oldIndex);
    area.data.set(videoKey(VIDEO_A), video(VIDEO_A));

    const originalGet = area.get;
    let failNextIndexRead = true;
    area.get = async (keys?: string | string[] | null) => {
      if (failNextIndexRead && keys === INDEX_KEY) {
        failNextIndexRead = false;
        throw new Error('transient storage failure');
      }
      return originalGet(keys);
    };

    const storage = createRiffStorage(area);
    const index = await storage.getIndex();

    expect(index.videoIds).toEqual([VIDEO_A]);
    expect(area.data.get(INDEX_KEY)).toEqual(oldIndex);
  });
});

describe('removeVideo', () => {
  it('removes the video, progress, and index entry', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.putVideo(video(VIDEO_A));
    await storage.putVideo(video(VIDEO_B));
    storage.enqueueProgress(VIDEO_A, progress());
    await storage.flush();

    await storage.removeVideo(VIDEO_A);

    expect(await storage.getVideo(VIDEO_A)).toBeNull();
    expect(await storage.getProgress(VIDEO_A)).toBeNull();
    expect(area.data.has(videoKey(VIDEO_A))).toBe(false);
    expect(area.data.has(progressKey(VIDEO_A))).toBe(false);
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_B]);
  });
});

describe('AI translation cache', () => {
  const CACHE_KEY = 'opencode-go|deepseek-v4.1-flash|high|1234abcd';
  const aiVideoId = (index: number) => `v${String(index).padStart(10, '0')}`;

  it('round-trips entries under the per-video key', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { now: () => NOW });

    await storage.putAiTranslations(VIDEO_A, {
      [CACHE_KEY]: { translation: 'xin chào', at: NOW },
    });

    expect(area.data.has(aiTranslationKey(VIDEO_A))).toBe(true);
    expect(await storage.getAiTranslations(VIDEO_A)).toEqual({
      version: 1,
      updatedAt: NOW,
      entries: {
        [CACHE_KEY]: { translation: 'xin chào', at: NOW },
      },
    });
    expect(await storage.getAiTranslations(VIDEO_B)).toBeNull();
  });

  it('merges new entries and refreshes updatedAt', async () => {
    const area = createMemoryArea();
    let clock = NOW;
    const storage = createRiffStorage(area, { now: () => clock });

    await storage.putAiTranslations(VIDEO_A, {
      first: { translation: 'một', at: clock },
    });
    clock += DAY;
    await storage.putAiTranslations(VIDEO_A, {
      second: { translation: 'hai', at: clock },
    });

    const cache = await storage.getAiTranslations(VIDEO_A);
    expect(cache?.updatedAt).toBe(clock);
    expect(Object.keys(cache?.entries ?? {}).sort()).toEqual([
      'first',
      'second',
    ]);
  });

  it('drops entries older than 30 days on read', async () => {
    const area = createMemoryArea();
    let clock = NOW;
    const storage = createRiffStorage(area, { now: () => clock });

    await storage.putAiTranslations(VIDEO_A, {
      [CACHE_KEY]: { translation: 'xin chào', at: clock },
    });

    clock = NOW + AI_TRANSLATION_TTL_MS - 1;
    expect(await storage.getAiTranslations(VIDEO_A)).not.toBeNull();

    clock = NOW + AI_TRANSLATION_TTL_MS;
    expect(await storage.getAiTranslations(VIDEO_A)).toBeNull();
    expect(area.data.has(aiTranslationKey(VIDEO_A))).toBe(false);
  });

  it('drops invalid cache documents and removes the key', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { now: () => NOW });
    area.data.set(aiTranslationKey(VIDEO_A), {
      version: 2,
      updatedAt: NOW,
      entries: {},
    });

    expect(await storage.getAiTranslations(VIDEO_A)).toBeNull();
    expect(area.data.has(aiTranslationKey(VIDEO_A))).toBe(false);
  });

  it('treats a future timestamp as expired', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { now: () => NOW });
    area.data.set(aiTranslationKey(VIDEO_A), {
      version: 1,
      updatedAt: NOW,
      entries: { [CACHE_KEY]: { translation: 'xin chào', at: NOW + 1 } },
    });

    expect(await storage.getAiTranslations(VIDEO_A)).toBeNull();
    expect(area.data.has(aiTranslationKey(VIDEO_A))).toBe(false);
  });

  it('caps entries per video, keeping the newest', async () => {
    const area = createMemoryArea();
    let clock = NOW;
    const storage = createRiffStorage(area, { now: () => clock });

    const entries: Record<string, AiTranslationEntry> = {};
    for (let index = 0; index < MAX_AI_TRANSLATION_ENTRIES; index += 1) {
      entries[`entry-${index}`] = {
        translation: `bản dịch ${index}`,
        at: clock,
      };
    }
    await storage.putAiTranslations(VIDEO_A, entries);

    clock += 1;
    await storage.putAiTranslations(VIDEO_A, {
      newest: { translation: 'mới nhất', at: clock },
    });

    const cache = await storage.getAiTranslations(VIDEO_A);
    expect(Object.keys(cache?.entries ?? {})).toHaveLength(
      MAX_AI_TRANSLATION_ENTRIES,
    );
    expect(cache?.entries.newest).toEqual({
      translation: 'mới nhất',
      at: clock,
    });
    expect(cache?.entries[`entry-${MAX_AI_TRANSLATION_ENTRIES - 1}`]).toBeUndefined();
  });

  it('caps the number of video cache documents', async () => {
    const area = createMemoryArea();
    let clock = NOW;
    const storage = createRiffStorage(area, { now: () => clock });

    for (let index = 0; index <= MAX_AI_TRANSLATION_VIDEOS; index += 1) {
      clock += 1000;
      await storage.putAiTranslations(aiVideoId(index), {
        [CACHE_KEY]: { translation: `bản dịch ${index}`, at: clock },
      });
    }

    const cacheKeys = [...area.data.keys()].filter((key) =>
      key.startsWith('ai-translation:'),
    );
    expect(cacheKeys).toHaveLength(MAX_AI_TRANSLATION_VIDEOS);
    expect(area.data.has(aiTranslationKey(aiVideoId(0)))).toBe(false);
    expect(
      area.data.has(aiTranslationKey(aiVideoId(MAX_AI_TRANSLATION_VIDEOS))),
    ).toBe(true);
  });

  it('evicts the oldest cache document when the area is at quota', async () => {
    const area = createMemoryArea();
    let clock = NOW;
    const storage = createRiffStorage(area, { now: () => clock });

    await storage.putAiTranslations(VIDEO_A, {
      [CACHE_KEY]: { translation: 'cũ', at: clock },
    });
    clock += DAY;
    area.failNextSetWithQuota = true;
    await storage.putAiTranslations(VIDEO_B, {
      [CACHE_KEY]: { translation: 'mới', at: clock },
    });

    expect(area.data.has(aiTranslationKey(VIDEO_A))).toBe(false);
    expect(await storage.getAiTranslations(VIDEO_B)).not.toBeNull();
  });

  it('removes the cache with its video', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { now: () => NOW });

    await storage.putVideo(video(VIDEO_A));
    await storage.putAiTranslations(VIDEO_A, {
      [CACHE_KEY]: { translation: 'xin chào', at: NOW },
    });
    await storage.removeVideo(VIDEO_A);

    expect(area.data.has(aiTranslationKey(VIDEO_A))).toBe(false);
  });

  it('clears only AI translation caches', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { now: () => NOW });

    await storage.putVideo(video(VIDEO_A));
    await storage.setAiKey('opencode-go', 'secret');
    await storage.putAiTranslations(VIDEO_A, {
      [CACHE_KEY]: { translation: 'xin chào', at: NOW },
    });
    await storage.putAiTranslations(VIDEO_B, {
      [CACHE_KEY]: { translation: 'tạm biệt', at: NOW },
    });

    await storage.clearAiTranslations();

    expect(area.data.has(aiTranslationKey(VIDEO_A))).toBe(false);
    expect(area.data.has(aiTranslationKey(VIDEO_B))).toBe(false);
    expect(await storage.getAiKey('opencode-go')).toBe('secret');
    expect(await storage.getVideo(VIDEO_A)).not.toBeNull();
  });

  it('rejects an invalid video id or cache entry', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { now: () => NOW });

    await expect(storage.getAiTranslations('bad')).rejects.toBeInstanceOf(
      StorageValidationError,
    );
    await expect(
      storage.putAiTranslations(VIDEO_A, {
        [CACHE_KEY]: { translation: '', at: NOW },
      }),
    ).rejects.toBeInstanceOf(StorageValidationError);
  });
});

describe('getRiffStorage', () => {
  it('refuses to bind when chrome.storage.local is unavailable', () => {
    expect(() => getRiffStorage()).toThrow(/chrome\.storage\.local/);
  });
});

describe('transcript cache freshness', () => {
  const recordAt = (fetchedAt: number, parserVersion = PARSER_VERSION): VideoRecord =>
    video(VIDEO_A, { transcript: transcript({ fetchedAt, parserVersion }) });

  it('accepts a fresh transcript from the same parser version', () => {
    expect(isTranscriptFresh(recordAt(NOW - DAY), NOW, PARSER_VERSION)).toBe(true);
  });

  it('expires once the transcript is seven days old', () => {
    expect(
      isTranscriptFresh(recordAt(NOW - TRANSCRIPT_TTL_MS + 1), NOW, PARSER_VERSION),
    ).toBe(true);
    expect(
      isTranscriptFresh(recordAt(NOW - TRANSCRIPT_TTL_MS), NOW, PARSER_VERSION),
    ).toBe(false);
    expect(
      isTranscriptFresh(recordAt(NOW - TRANSCRIPT_TTL_MS - 1), NOW, PARSER_VERSION),
    ).toBe(false);
  });

  it('rejects a different parser version even when the record is fresh', () => {
    expect(isTranscriptFresh(recordAt(NOW), NOW, PARSER_VERSION + 1)).toBe(false);
  });

  it('treats a future fetchedAt as stale', () => {
    expect(isTranscriptFresh(recordAt(NOW + 1), NOW, PARSER_VERSION)).toBe(false);
  });

  it('never treats an empty transcript as a fresh cache', () => {
    expect(
      isTranscriptFresh(
        video(VIDEO_A, { transcript: transcript({ segments: [] }) }),
        NOW,
        PARSER_VERSION,
      ),
    ).toBe(false);
  });

  it('uses the injected clock through the storage adapter', () => {
    const storage = createRiffStorage(createMemoryArea(), { now: () => NOW });

    expect(storage.isFresh(recordAt(NOW - DAY), PARSER_VERSION)).toBe(true);
    expect(storage.isFresh(recordAt(NOW - TRANSCRIPT_TTL_MS), PARSER_VERSION)).toBe(false);
  });
});

describe('quota eviction', () => {
  async function saveWithLastOpened(
    storage: ReturnType<typeof createRiffStorage>,
    videoId: string,
    lastOpenedAt: number,
  ): Promise<void> {
    await storage.putVideo(video(videoId));
    storage.enqueueProgress(videoId, progress({ lastOpenedAt }));
    await storage.flush();
  }

  it('evicts the least recently opened video when the video cap is exceeded', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { limits: { maxVideos: 2 } });

    await saveWithLastOpened(storage, VIDEO_A, NOW - 2 * DAY);
    await saveWithLastOpened(storage, VIDEO_B, NOW - DAY);
    await saveWithLastOpened(storage, VIDEO_C, NOW);

    expect(await storage.getVideo(VIDEO_A)).toBeNull();
    expect(await storage.getProgress(VIDEO_A)).toBeNull();
    expect(await storage.getVideo(VIDEO_B)).toEqual(video(VIDEO_B));
    expect(await storage.getVideo(VIDEO_C)).toEqual(video(VIDEO_C));
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_B, VIDEO_C]);
  });

  it('never evicts the active video while updating it', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { limits: { maxVideos: 1 } });

    await saveWithLastOpened(storage, VIDEO_A, NOW - DAY);
    await storage.putVideo({ ...video(VIDEO_A), title: 'Updated title' });

    expect((await storage.getVideo(VIDEO_A))?.title).toBe('Updated title');
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_A]);
  });

  it('evicts by the byte budget, keeping the current video', async () => {
    const area = createMemoryArea();
    const unit = videoKey(VIDEO_A).length + JSON.stringify(video(VIDEO_A)).length;
    const storage = createRiffStorage(area, {
      limits: { maxVideoBytes: unit * 2 },
    });

    await saveWithLastOpened(storage, VIDEO_A, NOW - 2 * DAY);
    await saveWithLastOpened(storage, VIDEO_B, NOW - DAY);
    await saveWithLastOpened(storage, VIDEO_C, NOW);

    expect(await storage.getVideo(VIDEO_A)).toBeNull();
    expect(await storage.getVideo(VIDEO_B)).not.toBeNull();
    expect(await storage.getVideo(VIDEO_C)).not.toBeNull();
  });

  it('rejects a single video over the byte budget', async () => {
    const area = createMemoryArea();
    const unit = videoKey(VIDEO_A).length + JSON.stringify(video(VIDEO_A)).length;
    const storage = createRiffStorage(area, {
      limits: { maxVideoBytes: unit - 1 },
    });

    await expect(storage.putVideo(video(VIDEO_A))).rejects.toBeInstanceOf(
      StorageQuotaError,
    );
    expect(await storage.getVideo(VIDEO_A)).toBeNull();
  });

  it('evicts to keep the whole store under the area QUOTA_BYTES budget', async () => {
    const area = createMemoryArea();
    const unit = videoKey(VIDEO_A).length + JSON.stringify(video(VIDEO_A)).length;
    const storage = createRiffStorage(area);
    await saveWithLastOpened(storage, VIDEO_A, NOW - DAY);

    const used = await storage.getBytesInUse();
    expect(used).not.toBeNull();
    area.QUOTA_BYTES = (used ?? 0) + Math.floor(unit / 2);

    await saveWithLastOpened(storage, VIDEO_B, NOW);

    expect(await storage.getVideo(VIDEO_A)).toBeNull();
    expect(await storage.getVideo(VIDEO_B)).toEqual(video(VIDEO_B));
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_B]);
  });

  it('refuses a video the area QUOTA_BYTES budget cannot hold', async () => {
    const area = createMemoryArea();
    area.QUOTA_BYTES = 1;
    const storage = createRiffStorage(area);

    await expect(storage.putVideo(video(VIDEO_A))).rejects.toBeInstanceOf(
      StorageQuotaError,
    );
    expect(area.data.has(videoKey(VIDEO_A))).toBe(false);
  });

  it('retries a QUOTA_BYTES failure by evicting the LRU video', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { limits: { maxVideos: MAX_VIDEOS } });

    await saveWithLastOpened(storage, VIDEO_A, NOW - 2 * DAY);
    await saveWithLastOpened(storage, VIDEO_B, NOW - DAY);
    area.failNextSetWithQuota = true;

    await saveWithLastOpened(storage, VIDEO_C, NOW);

    expect(await storage.getVideo(VIDEO_A)).toBeNull();
    expect(await storage.getVideo(VIDEO_B)).not.toBeNull();
    expect(await storage.getVideo(VIDEO_C)).not.toBeNull();
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_B, VIDEO_C]);
  });

  it('never records a video id whose write failed on quota', async () => {
    const area = createMemoryArea();
    area.data.set(INDEX_KEY, createDefaultIndex());
    const storage = createRiffStorage(area);
    area.failNextSetWithQuota = true;

    await expect(storage.putVideo(video(VIDEO_A))).rejects.toBeInstanceOf(
      StorageQuotaError,
    );

    expect(area.data.has(videoKey(VIDEO_A))).toBe(false);
    const persisted = area.data.get(INDEX_KEY) as Index | undefined;
    expect(persisted?.videoIds ?? []).not.toContain(VIDEO_A);
    expect((await storage.getIndex()).videoIds).not.toContain(VIDEO_A);
  });

  it('keeps an existing id in the index when its record survived a failed update', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    await saveWithLastOpened(storage, VIDEO_A, NOW);

    area.failNextSetWithQuota = true;
    await expect(
      storage.putVideo({ ...video(VIDEO_A), title: 'Retitled but not stored' }),
    ).rejects.toBeInstanceOf(StorageQuotaError);

    expect((await storage.getVideo(VIDEO_A))?.title).toBe(`Video ${VIDEO_A}`);
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_A]);
  });

  it('reclaims orphan video records before evicting indexed videos', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { limits: { maxVideos: MAX_VIDEOS } });
    await saveWithLastOpened(storage, VIDEO_A, NOW - DAY);
    // Orphan: the record exists but the index no longer references it.
    area.data.set(videoKey(VIDEO_C), video(VIDEO_C));
    area.failNextSetWithQuota = true;

    await saveWithLastOpened(storage, VIDEO_B, NOW);

    expect(area.data.has(videoKey(VIDEO_C))).toBe(false);
    expect(await storage.getVideo(VIDEO_A)).toEqual(video(VIDEO_A));
    expect(await storage.getVideo(VIDEO_B)).toEqual(video(VIDEO_B));
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_A, VIDEO_B]);
  });

  it('removes an orphan AI translation cache before evicting indexed videos', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { limits: { maxVideos: MAX_VIDEOS } });
    await saveWithLastOpened(storage, VIDEO_A, NOW - DAY);
    area.data.set(aiTranslationKey(VIDEO_C), {
      version: 1,
      updatedAt: NOW,
      entries: {
        'opencode-go|model|high|1234abcd': {
          translation: 'bản dịch mồ côi',
          at: NOW,
        },
      },
    });
    area.failNextSetWithQuota = true;

    await saveWithLastOpened(storage, VIDEO_B, NOW);

    expect(area.data.has(aiTranslationKey(VIDEO_C))).toBe(false);
    expect(await storage.getVideo(VIDEO_A)).toEqual(video(VIDEO_A));
    expect(await storage.getVideo(VIDEO_B)).toEqual(video(VIDEO_B));
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_A, VIDEO_B]);
  });

  it('removes the AI translation cache of an evicted video', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area, { limits: { maxVideos: 2 } });

    await saveWithLastOpened(storage, VIDEO_A, NOW - 2 * DAY);
    await saveWithLastOpened(storage, VIDEO_B, NOW - DAY);
    await storage.putAiTranslations(VIDEO_A, {
      'opencode-go|model|high|1234abcd': {
        translation: 'xin chào',
        at: NOW,
      },
    });

    await saveWithLastOpened(storage, VIDEO_C, NOW);

    expect(await storage.getVideo(VIDEO_A)).toBeNull();
    expect(area.data.has(aiTranslationKey(VIDEO_A))).toBe(false);
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_B, VIDEO_C]);
  });
});

describe('settings updates', () => {
  it('merges a patch with the stored index', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    await storage.saveIndex({
      ...createDefaultIndex(),
      settings: { ...DEFAULT_SETTINGS, uiLang: 'en' },
    });

    await storage.updateSettings({ theme: 'dark', defaultRepeats: 5 });

    expect((await storage.getIndex()).settings).toEqual({
      ...DEFAULT_SETTINGS,
      uiLang: 'en',
      theme: 'dark',
      defaultRepeats: 5,
    });
  });

  it('persists the panel surface and width so broadcasts see the change', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({
      panelSurface: 'in-page',
      inPagePanelWidth: 480,
    });

    const settings = (await storage.getIndex()).settings;
    expect(settings.panelSurface).toBe('in-page');
    expect(settings.inPagePanelWidth).toBe(480);
    // The background relays settings whenever the `index` key changes.
    expect(area.setCalls.some((keys) => keys.includes(INDEX_KEY))).toBe(true);
    expect(area.data.get(INDEX_KEY)).toMatchObject({
      settings: { panelSurface: 'in-page', inPagePanelWidth: 480 },
    });
  });

  it('rejects unknown surfaces and out-of-bounds or fractional widths', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.updateSettings({
      panelSurface: 'in-page',
      inPagePanelWidth: 480,
    });

    for (const panelSurface of ['overlay', 'inpage', ''] as const) {
      await expect(
        storage.updateSettings({ panelSurface: panelSurface as never }),
      ).rejects.toBeInstanceOf(StorageValidationError);
    }
    for (const inPagePanelWidth of [
      IN_PAGE_PANEL_WIDTH_MIN - 1,
      IN_PAGE_PANEL_WIDTH_MAX + 1,
      400.5,
      Number.NaN,
    ]) {
      await expect(
        storage.updateSettings({ inPagePanelWidth: inPagePanelWidth as never }),
      ).rejects.toBeInstanceOf(StorageValidationError);
    }

    const settings = (await storage.getIndex()).settings;
    expect(settings.panelSurface).toBe('in-page');
    expect(settings.inPagePanelWidth).toBe(480);
  });

  it('keeps video ids when a settings write races a video write', async () => {
    const area = createMemoryArea({ delayMs: 5 });
    const storage = createRiffStorage(area);

    await Promise.all([
      storage.updateSettings({ theme: 'dark' }),
      storage.putVideo(video(VIDEO_A)),
    ]);

    const index = await storage.getIndex();
    expect(index.videoIds).toEqual([VIDEO_A]);
    expect(index.settings.theme).toBe('dark');
  });
});

describe('write serialization', () => {
  it('never overlaps queued writes from concurrent flushes', async () => {
    const area = createMemoryArea({ delayMs: 5 });
    const storage = createRiffStorage(area);

    storage.enqueueProgress(VIDEO_A, progress());
    const first = storage.flush();
    // Let the first flush leave the queue and enter area.set.
    await new Promise((resolve) => setTimeout(resolve, 0));
    storage.enqueueProgress(VIDEO_B, progress());
    const second = storage.flush();

    await Promise.all([first, second]);

    expect(area.setCalls).toHaveLength(2);
    expect(area.stats.maxConcurrentSets).toBe(1);
    expect(area.data.has(progressKey(VIDEO_A))).toBe(true);
    expect(area.data.has(progressKey(VIDEO_B))).toBe(true);
  });
});
