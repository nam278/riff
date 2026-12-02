import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AiTranslationCache } from '@/lib/storage';

const storage = vi.hoisted(() => ({
  getAiTranslations: vi.fn(),
  putAiTranslations: vi.fn(),
  clearAiTranslations: vi.fn(),
}));

vi.mock('@/lib/storage', () => ({
  getRiffStorage: () => storage,
}));

import {
  readAiTranslationCache,
} from '@/features/translation/ai-translation';
import {
  clearPersistentAiTranslationCache,
  ensureAiTranslationCacheLoaded,
  forgetAiTranslationVideo,
  getAiTranslationCacheGeneration,
  recordAiTranslation,
} from '@/features/translation/ai-translation-cache';

function cacheWith(
  entries: AiTranslationCache['entries'],
): AiTranslationCache {
  return { version: 1, updatedAt: 1_700_000_000_000, entries };
}

beforeEach(async () => {
  vi.useFakeTimers();
  storage.getAiTranslations.mockReset().mockResolvedValue(null);
  storage.putAiTranslations.mockReset().mockResolvedValue(undefined);
  storage.clearAiTranslations.mockReset().mockResolvedValue(undefined);
  await clearPersistentAiTranslationCache();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AI translation persistent cache', () => {
  it('reads and seeds each video once', async () => {
    storage.getAiTranslations.mockResolvedValue(
      cacheWith({
        'opencode-go|model|low|abc': {
          translation: 'xin chào',
          at: 1_700_000_000_000,
        },
      }),
    );

    await ensureAiTranslationCacheLoaded('video-1');
    await ensureAiTranslationCacheLoaded('video-1');

    expect(storage.getAiTranslations).toHaveBeenCalledTimes(1);
    expect(readAiTranslationCache('opencode-go|model|low|abc')).toBe(
      'xin chào',
    );
  });

  it('writes behind a debounce and flushes on demand', async () => {
    const generation = getAiTranslationCacheGeneration();
    expect(
      recordAiTranslation('video-1', 'key', 'xin chào', generation),
    ).toBe(true);

    expect(storage.putAiTranslations).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(storage.putAiTranslations).toHaveBeenCalledWith('video-1', {
      key: { translation: 'xin chào', at: expect.any(Number) },
    });
  });

  it('drops an in-flight result after the cache is cleared', async () => {
    const generation = getAiTranslationCacheGeneration();
    await clearPersistentAiTranslationCache();

    expect(
      recordAiTranslation('video-1', 'key', 'xin chào', generation),
    ).toBe(false);
    expect(readAiTranslationCache('key')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1000);
    expect(storage.putAiTranslations).not.toHaveBeenCalled();
  });

  it('does not seed the session from a load that raced a clear', async () => {
    let resolveLoad!: (value: AiTranslationCache | null) => void;
    storage.getAiTranslations.mockReturnValue(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );

    const load = ensureAiTranslationCacheLoaded('video-1');
    await clearPersistentAiTranslationCache();
    resolveLoad(
      cacheWith({ key: { translation: 'xin chào', at: 1_700_000_000_000 } }),
    );
    await load;

    expect(readAiTranslationCache('key')).toBeUndefined();
  });

  it('drops pending writes and session entries when a video is removed', async () => {
    const generation = getAiTranslationCacheGeneration();
    recordAiTranslation('video-1', 'key', 'xin chào', generation);
    expect(readAiTranslationCache('key')).toBe('xin chào');

    await forgetAiTranslationVideo('video-1');

    expect(readAiTranslationCache('key')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1000);
    expect(storage.putAiTranslations).not.toHaveBeenCalled();
  });
});
