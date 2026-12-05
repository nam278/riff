import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AiModel, AiProvider } from '@/lib/ai';
import type { AiTranslationCache } from '@/lib/storage';

const storage = vi.hoisted(() => ({
  getAiTranslations: vi.fn(),
  putAiTranslations: vi.fn(),
  clearAiTranslations: vi.fn(),
}));

const request = vi.hoisted(() => ({
  requestAiTranslation: vi.fn(),
  requestAiTranslationBatch: vi.fn(),
}));

vi.mock('@/lib/storage', () => ({
  getRiffStorage: () => storage,
}));

vi.mock('@/features/translation/ai-translation', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@/features/translation/ai-translation')
    >();
  return {
    ...actual,
    requestAiTranslation: request.requestAiTranslation,
    requestAiTranslationBatch: request.requestAiTranslationBatch,
  };
});

import {
  aiTranslationCacheKey,
  readAiTranslationCache,
  writeAiTranslationCache,
} from '@/features/translation/ai-translation';
import {
  clearPersistentAiTranslationCache,
  ensureAiTranslationCacheLoaded,
  flushAiTranslationWrites,
  forgetAiTranslationVideo,
  getAiTranslationCacheGeneration,
  invalidateAiTranslationCacheMemory,
  recordAiTranslation,
  translateBatchWithAiCache,
  translateWithAiCache,
} from '@/features/translation/ai-translation-cache';

function cacheWith(
  entries: AiTranslationCache['entries'],
): AiTranslationCache {
  return { version: 1, updatedAt: 1_700_000_000_000, entries };
}

const provider: AiProvider = {
  id: 'opencode-go',
  label: 'OpenCode Go',
  modelsUrl: 'https://opencode.ai/inference/go/v1/models',
  chatBaseUrl: 'https://opencode.ai/inference/go/openai/v1',
  requiresKey: true,
};

const model: AiModel = {
  id: 'model',
  name: 'Model',
  providerId: provider.id,
  efforts: [],
  baseUrl: provider.chatBaseUrl,
  inputPrice: null,
  outputPrice: null,
};

const REQUEST_KEY = aiTranslationCacheKey({
  providerId: provider.id,
  modelId: model.id,
  effort: 'low',
  providerBaseUrl: provider.chatBaseUrl,
  text: 'hello',
  context: '',
});

function translateInput(overrides: {
  text?: string;
  context?: string;
  shouldRecord?: () => boolean;
} = {}) {
  return {
    videoId: 'video-1',
    provider,
    model,
    effort: 'low',
      providerBaseUrl: provider.chatBaseUrl,
    apiKey: 'secret',
    sessionId: 'session',
    text: overrides.text ?? 'hello',
    context: overrides.context ?? '',
    shouldRecord: overrides.shouldRecord,
  };
}

function keyFor(text: string, context = ''): string {
  return aiTranslationCacheKey({
    providerId: provider.id,
    modelId: model.id,
    effort: 'low',
    providerBaseUrl: provider.chatBaseUrl,
    text,
    context,
  });
}

function batchInput(
  targets: Array<{ text: string; context: string }>,
  fallbackToSingles = false,
) {
  return {
    videoId: 'video-1',
    provider,
    model,
    effort: 'low',
      providerBaseUrl: provider.chatBaseUrl,
    apiKey: 'secret',
    sessionId: 'session',
    targets,
    fallbackToSingles,
  };
}

beforeEach(async () => {
  vi.useFakeTimers();
  storage.getAiTranslations.mockReset().mockResolvedValue(null);
  storage.putAiTranslations.mockReset().mockResolvedValue(undefined);
  storage.clearAiTranslations.mockReset().mockResolvedValue(undefined);
  request.requestAiTranslation.mockReset();
  request.requestAiTranslationBatch.mockReset();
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

  it('picks up a translation written by another context after the first load', async () => {
    storage.getAiTranslations.mockResolvedValueOnce(null);
    await ensureAiTranslationCacheLoaded('video-1');
    expect(storage.getAiTranslations).toHaveBeenCalledTimes(1);

    storage.getAiTranslations.mockResolvedValueOnce(
      cacheWith({
        [REQUEST_KEY]: {
          translation: 'xin chào',
          at: 1_700_000_000_000,
        },
      }),
    );

    await expect(
      translateWithAiCache(translateInput({ text: 'hello' })),
    ).resolves.toBe('xin chào');

    expect(request.requestAiTranslation).not.toHaveBeenCalled();
    expect(storage.getAiTranslations).toHaveBeenCalledTimes(2);
    expect(readAiTranslationCache(REQUEST_KEY)).toBe('xin chào');
  });

  it('lets a newer refresh win over an older in-flight read', async () => {
    let resolveFirst!: (value: AiTranslationCache | null) => void;
    let resolveSecond!: (value: AiTranslationCache | null) => void;

    storage.getAiTranslations
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );

    const first = ensureAiTranslationCacheLoaded('video-1', { refresh: true });
    const second = ensureAiTranslationCacheLoaded('video-1', { refresh: true });

    resolveSecond(
      cacheWith({ 'key-new': { translation: 'mới', at: 2_000 } }),
    );
    await second;
    expect(readAiTranslationCache('key-new')).toBe('mới');

    resolveFirst(
      cacheWith({ 'key-old': { translation: 'cũ', at: 1_000 } }),
    );
    await first;

    expect(readAiTranslationCache('key-old')).toBeUndefined();
    expect(readAiTranslationCache('key-new')).toBe('mới');
  });

  it('retries a failed refresh on the next miss', async () => {
    const worldKey = aiTranslationCacheKey({
      providerId: provider.id,
      modelId: model.id,
      effort: 'low',
      providerBaseUrl: provider.chatBaseUrl,
      text: 'world',
      context: '',
    });

    storage.getAiTranslations.mockRejectedValueOnce(new Error('read failed'));
    request.requestAiTranslation.mockResolvedValueOnce({
      cacheKey: REQUEST_KEY,
      translation: 'tạm',
    });

    await expect(
      translateWithAiCache(translateInput({ text: 'hello' })),
    ).resolves.toBe('tạm');
    expect(storage.getAiTranslations).toHaveBeenCalledTimes(1);

    storage.getAiTranslations.mockResolvedValueOnce(
      cacheWith({
        [worldKey]: { translation: 'thế giới', at: 1_700_000_000_000 },
      }),
    );

    await expect(
      translateWithAiCache(translateInput({ text: 'world' })),
    ).resolves.toBe('thế giới');
    expect(request.requestAiTranslation).toHaveBeenCalledTimes(1);
    expect(storage.getAiTranslations).toHaveBeenCalledTimes(2);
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

  it('invalidates session and in-flight writes after another context clears', async () => {
    const generation = getAiTranslationCacheGeneration();
    recordAiTranslation('video-1', 'key', 'xin chào', generation);

    invalidateAiTranslationCacheMemory();

    expect(getAiTranslationCacheGeneration()).toBe(generation + 1);
    expect(readAiTranslationCache('key')).toBeUndefined();
    expect(recordAiTranslation('video-1', 'key', 'mới', generation)).toBe(
      false,
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(storage.putAiTranslations).not.toHaveBeenCalled();
  });

  it('drops a queued flush when the cache is invalidated before it runs', async () => {
    const generation = getAiTranslationCacheGeneration();
    recordAiTranslation('video-1', 'key', 'xin chào', generation);

    const flush = flushAiTranslationWrites();
    invalidateAiTranslationCacheMemory();
    await flush;

    expect(storage.putAiTranslations).not.toHaveBeenCalled();
  });

  it('reads the session cache before requesting and records a miss', async () => {
    request.requestAiTranslation.mockResolvedValue({
      cacheKey: REQUEST_KEY,
      translation: 'xin chào',
    });

    await expect(
      translateWithAiCache(translateInput({ text: '  hello  ' })),
    ).resolves.toBe('xin chào');
    expect(request.requestAiTranslation).toHaveBeenCalledTimes(1);
    expect(readAiTranslationCache(REQUEST_KEY)).toBe('xin chào');

    await expect(
      translateWithAiCache(translateInput({ text: 'hello' })),
    ).resolves.toBe('xin chào');
    expect(request.requestAiTranslation).toHaveBeenCalledTimes(1);
    expect(storage.getAiTranslations).toHaveBeenCalledTimes(1);
  });

  it('keeps contexts apart and reuses only the matching one', async () => {
    request.requestAiTranslation.mockImplementation(
      async (input: { text: string; context: string }) => ({
        cacheKey: aiTranslationCacheKey({
          providerId: provider.id,
          modelId: model.id,
          effort: 'low',
      providerBaseUrl: provider.chatBaseUrl,
          text: input.text,
          context: input.context,
        }),
        translation: `${input.context} -> vi`,
      }),
    );

    await expect(
      translateWithAiCache(translateInput({ text: 'hello', context: 'first' })),
    ).resolves.toBe('first -> vi');
    await expect(
      translateWithAiCache(translateInput({ text: 'hello', context: 'second' })),
    ).resolves.toBe('second -> vi');
    expect(request.requestAiTranslation).toHaveBeenCalledTimes(2);
    expect(request.requestAiTranslation).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: 'hello', context: 'second' }),
    );

    await expect(
      translateWithAiCache(translateInput({ text: 'hello', context: 'first' })),
    ).resolves.toBe('first -> vi');
    expect(request.requestAiTranslation).toHaveBeenCalledTimes(2);
  });

  it('returns a translation without persisting when it became stale', async () => {
    request.requestAiTranslation.mockResolvedValue({
      cacheKey: REQUEST_KEY,
      translation: 'xin chào',
    });

    await expect(
      translateWithAiCache(translateInput({ shouldRecord: () => false })),
    ).resolves.toBe('xin chào');
    expect(readAiTranslationCache(REQUEST_KEY)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1000);
    expect(storage.putAiTranslations).not.toHaveBeenCalled();
  });

  it('drops a response that resolves after a cache clear', async () => {
    let resolveLoad!: (value: AiTranslationCache | null) => void;
    storage.getAiTranslations.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );

    let resolveRequest!: (value: {
      cacheKey: string;
      translation: string | null;
    }) => void;
    let requestStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      requestStarted = resolve;
    });
    request.requestAiTranslation.mockImplementationOnce(() => {
      requestStarted();
      return new Promise((resolve) => {
        resolveRequest = resolve;
      });
    });

    const pending = translateWithAiCache(translateInput());
    resolveLoad(null);
    await started;
    expect(request.requestAiTranslation).toHaveBeenCalledTimes(1);

    await clearPersistentAiTranslationCache();
    resolveRequest({ cacheKey: REQUEST_KEY, translation: 'xin chào' });

    await expect(pending).resolves.toBe('xin chào');
    expect(readAiTranslationCache(REQUEST_KEY)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1000);
    expect(storage.putAiTranslations).not.toHaveBeenCalled();
  });
});

describe('AI translation batch cache', () => {
  const targets = [
    { text: 'hello', context: 'before' },
    { text: 'world', context: 'hello' },
  ];

  it('returns session hits without loading or calling the provider', async () => {
    writeAiTranslationCache(keyFor('hello', 'before'), 'xin chào');
    writeAiTranslationCache(keyFor('world', 'hello'), 'thế giới');

    await expect(translateBatchWithAiCache(batchInput(targets))).resolves.toEqual(
      ['xin chào', 'thế giới'],
    );
    expect(storage.getAiTranslations).not.toHaveBeenCalled();
    expect(request.requestAiTranslationBatch).not.toHaveBeenCalled();
    expect(request.requestAiTranslation).not.toHaveBeenCalled();
  });

  it('requests only missing lines in one batch and records each', async () => {
    writeAiTranslationCache(keyFor('hello', 'before'), 'xin chào');
    request.requestAiTranslationBatch.mockResolvedValue(['thế giới']);

    await expect(translateBatchWithAiCache(batchInput(targets))).resolves.toEqual(
      ['xin chào', 'thế giới'],
    );

    expect(request.requestAiTranslationBatch).toHaveBeenCalledTimes(1);
    expect(request.requestAiTranslationBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        targets: [{ text: 'world', context: 'hello' }],
      }),
    );
    expect(readAiTranslationCache(keyFor('world', 'hello'))).toBe('thế giới');

    await vi.advanceTimersByTimeAsync(1000);
    expect(storage.putAiTranslations).toHaveBeenCalledTimes(1);
    expect(storage.putAiTranslations).toHaveBeenCalledWith('video-1', {
      [keyFor('world', 'hello')]: expect.objectContaining({
        translation: 'thế giới',
      }),
    });
  });

  it('falls back to single requests when the batch is invalid', async () => {
    request.requestAiTranslationBatch.mockResolvedValue(null);
    request.requestAiTranslation.mockImplementation(
      async (input: { text: string; context: string }) => ({
        cacheKey: keyFor(input.text, input.context),
        translation: `vi:${input.text}`,
      }),
    );

    await expect(
      translateBatchWithAiCache(batchInput(targets, true)),
    ).resolves.toEqual(['vi:hello', 'vi:world']);

    expect(request.requestAiTranslation).toHaveBeenCalledTimes(2);
    expect(request.requestAiTranslation).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ text: 'hello', context: 'before' }),
    );
    expect(request.requestAiTranslation).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ text: 'world', context: 'hello' }),
    );
  });

  it('falls back to single requests when the provider throws', async () => {
    request.requestAiTranslationBatch.mockRejectedValue(new Error('network'));
    request.requestAiTranslation.mockResolvedValue({
      cacheKey: keyFor('hello', 'before'),
      translation: 'xin chào',
    });

    await expect(
      translateBatchWithAiCache(batchInput([targets[0]!], true)),
    ).resolves.toEqual(['xin chào']);
    expect(request.requestAiTranslation).toHaveBeenCalledTimes(1);
  });

  it('owns no fallback unless the caller opts in', async () => {
    request.requestAiTranslationBatch.mockResolvedValue(null);

    await expect(translateBatchWithAiCache(batchInput(targets))).resolves.toEqual(
      [null, null],
    );
    expect(request.requestAiTranslation).not.toHaveBeenCalled();
  });

  it('returns null for a line the opted-in fallback cannot translate', async () => {
    request.requestAiTranslationBatch.mockResolvedValue(null);
    request.requestAiTranslation.mockResolvedValue({
      cacheKey: keyFor('hello', 'before'),
      translation: null,
    });

    await expect(
      translateBatchWithAiCache(batchInput([targets[0]!], true)),
    ).resolves.toEqual([null]);
  });
});
