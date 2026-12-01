import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SETTINGS,
  INDEX_KEY,
  MAX_VIDEOS,
  StorageQuotaError,
  StorageValidationError,
  TRANSCRIPT_TTL_MS,
  createDefaultIndex,
  createRiffStorage,
  getRiffStorage,
  isTranscriptFresh,
  progressKey,
  segmentId,
  videoKey,
  type Index,
  type Progress,
  type StorageAreaLike,
  type TranscriptRecord,
  type VideoRecord,
} from '../lib/storage';
import { PARSER_VERSION, mergeCuesIntoSegments } from '../lib/youtube';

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
  let total = 0;
  for (const [key, value] of data) {
    total += key.length + JSON.stringify(value).length;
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
      let total = 0;
      for (const key of list) {
        if (data.has(key)) {
          total += key.length + JSON.stringify(data.get(key)).length;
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
    storage.enqueue(progressKey(VIDEO_A), progress());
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
    storage.enqueue(progressKey(VIDEO_A), progress());
    await storage.flush();

    expect(await storage.getVideo(VIDEO_A)).toEqual(video(VIDEO_A));
    expect(await storage.getBytesInUse()).toBeGreaterThan(0);
  });

  it('reports stored bytes through getBytesInUse', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    await storage.putVideo(video(VIDEO_A));
    storage.enqueue(progressKey(VIDEO_A), progress());
    await storage.flush();

    expect(await storage.getBytesInUse()).toBe(storedBytes(area.data));
  });

  it('drops invalid queued payloads without touching valid writes', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);

    storage.enqueue(progressKey(VIDEO_A), { ...progress(), activeSegmentId: 7 });
    storage.enqueue(progressKey(VIDEO_B), progress());
    await storage.flush();

    expect(area.data.has(progressKey(VIDEO_A))).toBe(false);
    expect(area.data.get(progressKey(VIDEO_B))).toEqual(progress());
  });

  it('rejects unsupported keys before they reach the queue', () => {
    const storage = createRiffStorage(createMemoryArea());
    expect(() => storage.enqueue('videos', {})).toThrow(StorageValidationError);
    expect(() => storage.enqueue('segmentIndex', {})).toThrow(StorageValidationError);
  });

  it('coalesces repeated queued writes to the same key', async () => {
    const area = createMemoryArea();
    const storage = createRiffStorage(area);
    const first = progress({ lastOpenedAt: NOW - DAY });
    const second = progress({ lastOpenedAt: NOW });

    storage.enqueue(progressKey(VIDEO_A), first);
    storage.enqueue(progressKey(VIDEO_A), second);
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
    storage.enqueue(progressKey(VIDEO_A), progress());
    await storage.flush();

    await storage.removeVideo(VIDEO_A);

    expect(await storage.getVideo(VIDEO_A)).toBeNull();
    expect(await storage.getProgress(VIDEO_A)).toBeNull();
    expect(area.data.has(videoKey(VIDEO_A))).toBe(false);
    expect(area.data.has(progressKey(VIDEO_A))).toBe(false);
    expect((await storage.getIndex()).videoIds).toEqual([VIDEO_B]);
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
    storage.enqueue(progressKey(videoId), progress({ lastOpenedAt }));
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

  it('reports a quota error when a single video cannot fit the byte budget', async () => {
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
});

describe('write serialization', () => {
  it('never overlaps queued writes from concurrent flushes', async () => {
    const area = createMemoryArea({ delayMs: 5 });
    const storage = createRiffStorage(area);

    storage.enqueue(progressKey(VIDEO_A), progress());
    const first = storage.flush();
    // Let the first flush leave the queue and enter area.set.
    await new Promise((resolve) => setTimeout(resolve, 0));
    storage.enqueue(progressKey(VIDEO_B), progress());
    const second = storage.flush();

    await Promise.all([first, second]);

    expect(area.setCalls).toHaveLength(2);
    expect(area.stats.maxConcurrentSets).toBe(1);
    expect(area.data.has(progressKey(VIDEO_A))).toBe(true);
    expect(area.data.has(progressKey(VIDEO_B))).toBe(true);
  });
});
