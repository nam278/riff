import { beforeEach, describe, expect, it, vi } from 'vitest';

const { cache, storage, ai } = vi.hoisted(() => {
  const provider = {
    id: 'opencode-go',
    label: 'OpenCode Go',
    modelsUrl: 'https://opencode.ai/models',
    chatBaseUrl: 'https://opencode.ai/v1',
    requiresKey: true,
  };
  const model = {
    id: 'model',
    name: 'Model',
    providerId: provider.id,
    efforts: ['low'],
    baseUrl: provider.chatBaseUrl,
    inputPrice: null,
    outputPrice: null,
  };
  return {
    cache: {
      translateBatchWithAiCache: vi.fn(),
      translateWithAiCache: vi.fn(),
      flushAiTranslationWrites: vi.fn(async () => {}),
    },
    storage: {
      getIndex: vi.fn(),
      getAiKey: vi.fn(),
    },
    ai: {
      provider,
      model,
      getProvider: vi.fn(),
      listModels: vi.fn(),
      complete: vi.fn(),
      aiFailureKind: vi.fn(() => 'failed'),
      resolveAiProvider: vi.fn(() => provider),
      manualAiModel: vi.fn(() => model),
      manualProvider: {
        id: 'manual',
        label: 'Tự cấu hình',
        modelsUrl: '',
        chatBaseUrl: '',
        requiresKey: false,
      },
    },
  };
});

vi.mock('@/features/translation/ai-translation-cache', () => cache);
vi.mock('@/lib/storage', () => ({
  getRiffStorage: () => storage,
}));

const { provider, model } = ai;

vi.mock('@/lib/ai', () => ({
  OPENCODE_GO_PROVIDER: ai.provider,
  MANUAL_AI_PROVIDER: ai.manualProvider,
  createAiSessionId: () => 'session',
  getAiProvider: ai.getProvider,
  listModels: ai.listModels,
  manualAiModel: ai.manualAiModel,
  resolveAiProvider: ai.resolveAiProvider,
  resolveAiModel: () => ai.model,
  resolveAiEffort: () => 'low',
  complete: ai.complete,
  aiFailureKind: ai.aiFailureKind,
}));

import {
  lookupGlossWithAi,
  translatePageSubtitleBatchWithAi,
  translatePageSubtitleWithAi,
} from '@/entrypoints/background/ai-translation';

const targets = [
  { text: 'Hello.', context: '' },
  { text: 'Next.', context: 'Hello.' },
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

async function flushTasks(): Promise<void> {
  // Drain the whole config chain (storage → key → catalog → request), not just
  // the first microtasks, so each test also passes in isolation.
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  cache.translateBatchWithAiCache.mockReset();
  cache.translateWithAiCache.mockReset();
  cache.flushAiTranslationWrites.mockClear();
  storage.getIndex.mockReset().mockResolvedValue({
    settings: {
      aiProvider: provider.id,
      aiModel: model.id,
      aiEffort: 'low',
    },
  });
  storage.getAiKey.mockReset().mockResolvedValue('secret');
  ai.getProvider.mockReset().mockReturnValue(provider);
  ai.listModels.mockReset().mockResolvedValue([model]);
  ai.complete.mockReset();
  ai.aiFailureKind.mockReset().mockReturnValue('failed');
});

describe('background AI translation seam', () => {
  it('resolves config once and flushes once for a batch', async () => {
    cache.translateBatchWithAiCache.mockResolvedValue(['Xin chào.', 'Tiếp.']);

    await expect(
      translatePageSubtitleBatchWithAi('video-1', targets),
    ).resolves.toEqual(['Xin chào.', 'Tiếp.']);

    expect(cache.translateBatchWithAiCache).toHaveBeenCalledTimes(1);
    expect(cache.translateBatchWithAiCache).toHaveBeenCalledWith({
      videoId: 'video-1',
      provider,
      model,
      effort: 'low',
      apiKey: 'secret',
      sessionId: 'session',
      targets,
    });
    expect(cache.flushAiTranslationWrites).toHaveBeenCalledTimes(1);
  });

  it('returns null when a batch line has no translation', async () => {
    cache.translateBatchWithAiCache.mockResolvedValue(['Xin chào.', null]);

    await expect(
      translatePageSubtitleBatchWithAi('video-1', targets),
    ).resolves.toBeNull();
    expect(cache.flushAiTranslationWrites).toHaveBeenCalledTimes(1);
  });

  it('does not call the provider without a key', async () => {
    storage.getAiKey.mockResolvedValue(null);

    await expect(
      translatePageSubtitleBatchWithAi('video-1', targets),
    ).resolves.toBeNull();
    expect(cache.translateBatchWithAiCache).not.toHaveBeenCalled();
    expect(cache.flushAiTranslationWrites).not.toHaveBeenCalled();
  });

  it('keeps the single sentence path on the same config seam', async () => {
    cache.translateWithAiCache.mockResolvedValue('Xin chào.');

    await expect(
      translatePageSubtitleWithAi('video-1', 'Hello.', 'Before.'),
    ).resolves.toBe('Xin chào.');

    expect(cache.translateWithAiCache).toHaveBeenCalledWith({
      videoId: 'video-1',
      provider,
      model,
      effort: 'low',
      apiKey: 'secret',
      sessionId: 'session',
      text: 'Hello.',
      context: 'Before.',
    });
    expect(cache.flushAiTranslationWrites).toHaveBeenCalledTimes(1);
  });
});

describe('background in-flight dedup', () => {
  it('shares one single request for the same key', async () => {
    const pending = deferred<string | null>();
    cache.translateWithAiCache.mockReturnValue(pending.promise);

    const first = translatePageSubtitleWithAi('video-1', 'Hello.', 'Before.');
    const second = translatePageSubtitleWithAi('video-1', 'Hello.', 'Before.');
    await flushTasks();

    expect(cache.translateWithAiCache).toHaveBeenCalledTimes(1);
    pending.resolve('Xin chào.');
    await expect(first).resolves.toBe('Xin chào.');
    await expect(second).resolves.toBe('Xin chào.');
  });

  it('keeps different contexts on separate requests', async () => {
    cache.translateWithAiCache.mockResolvedValue('ok');

    await Promise.all([
      translatePageSubtitleWithAi('video-1', 'Hello.', 'First.'),
      translatePageSubtitleWithAi('video-1', 'Hello.', 'Second.'),
    ]);

    expect(cache.translateWithAiCache).toHaveBeenCalledTimes(2);
  });

  it('shares one batch request for the same targets', async () => {
    const pending = deferred<Array<string | null>>();
    cache.translateBatchWithAiCache.mockReturnValue(pending.promise);

    const first = translatePageSubtitleBatchWithAi('video-1', targets);
    const second = translatePageSubtitleBatchWithAi('video-1', targets);
    await flushTasks();

    expect(cache.translateBatchWithAiCache).toHaveBeenCalledTimes(1);
    pending.resolve(['Xin chào.', 'Tiếp.']);
    await expect(first).resolves.toEqual(['Xin chào.', 'Tiếp.']);
    await expect(second).resolves.toEqual(['Xin chào.', 'Tiếp.']);
  });

  it('lets a batch join a single already in flight and batch only the rest', async () => {
    const single = deferred<string | null>();
    cache.translateWithAiCache.mockReturnValue(single.promise);
    cache.translateBatchWithAiCache.mockResolvedValue(['Tiếp.']);

    const first = translatePageSubtitleWithAi('video-1', 'Hello.', '');
    await flushTasks();
    const batched = translatePageSubtitleBatchWithAi('video-1', targets);
    await flushTasks();

    expect(cache.translateBatchWithAiCache).toHaveBeenCalledWith(
      expect.objectContaining({
        targets: [{ text: 'Next.', context: 'Hello.' }],
      }),
    );

    single.resolve('Xin chào.');
    await expect(first).resolves.toBe('Xin chào.');
    await expect(batched).resolves.toEqual(['Xin chào.', 'Tiếp.']);
  });

  it('lets a single join a batch already in flight', async () => {
    const batch = deferred<Array<string | null>>();
    cache.translateBatchWithAiCache.mockReturnValue(batch.promise);

    const batched = translatePageSubtitleBatchWithAi('video-1', targets);
    await flushTasks();
    const single = translatePageSubtitleWithAi('video-1', 'Hello.', '');
    await flushTasks();

    expect(cache.translateWithAiCache).not.toHaveBeenCalled();
    batch.resolve(['Xin chào.', 'Tiếp.']);
    await expect(batched).resolves.toEqual(['Xin chào.', 'Tiếp.']);
    await expect(single).resolves.toBe('Xin chào.');
  });

  it('clears a failed single so the next request retries', async () => {
    cache.translateWithAiCache
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce('Xin chào.');

    await expect(
      translatePageSubtitleWithAi('video-1', 'Hello.', ''),
    ).rejects.toThrow('network');
    await expect(
      translatePageSubtitleWithAi('video-1', 'Hello.', ''),
    ).resolves.toBe('Xin chào.');
    expect(cache.translateWithAiCache).toHaveBeenCalledTimes(2);
  });

  it('clears a failed batch so the next request retries', async () => {
    cache.translateBatchWithAiCache
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(['Xin chào.', 'Tiếp.']);

    await expect(
      translatePageSubtitleBatchWithAi('video-1', targets),
    ).resolves.toBeNull();
    await expect(
      translatePageSubtitleBatchWithAi('video-1', targets),
    ).resolves.toEqual(['Xin chào.', 'Tiếp.']);
    expect(cache.translateBatchWithAiCache).toHaveBeenCalledTimes(2);
  });

  it('releases a shared single waiter when the owner fails', async () => {
    const pending = deferred<string | null>();
    cache.translateWithAiCache.mockReturnValueOnce(pending.promise);

    const owner = translatePageSubtitleWithAi('video-1', 'Hello.', 'Before.');
    const waiter = translatePageSubtitleWithAi('video-1', 'Hello.', 'Before.');
    await flushTasks();
    expect(cache.translateWithAiCache).toHaveBeenCalledTimes(1);

    pending.reject(new Error('network'));

    // The owner sees the provider error; the waiter only shares its outcome.
    await expect(owner).rejects.toThrow('network');
    await expect(waiter).resolves.toBeNull();

    cache.translateWithAiCache.mockResolvedValueOnce('Xin chào.');
    await expect(
      translatePageSubtitleWithAi('video-1', 'Hello.', 'Before.'),
    ).resolves.toBe('Xin chào.');
    expect(cache.translateWithAiCache).toHaveBeenCalledTimes(2);
  });

  it('releases a single waiting on a failed batch', async () => {
    const pending = deferred<Array<string | null>>();
    cache.translateBatchWithAiCache.mockReturnValueOnce(pending.promise);

    const batched = translatePageSubtitleBatchWithAi('video-1', [targets[0]!]);
    await flushTasks();
    const joined = translatePageSubtitleWithAi('video-1', 'Hello.', '');
    await flushTasks();
    expect(cache.translateWithAiCache).not.toHaveBeenCalled();

    pending.reject(new Error('network'));

    await expect(batched).resolves.toBeNull();
    await expect(joined).resolves.toBeNull();

    cache.translateBatchWithAiCache.mockResolvedValueOnce(['Xin chào.']);
    await expect(
      translatePageSubtitleBatchWithAi('video-1', [targets[0]!]),
    ).resolves.toEqual(['Xin chào.']);
    expect(cache.translateBatchWithAiCache).toHaveBeenCalledTimes(2);
  });
});

describe('background AI lookup gloss', () => {
  it('uses the shared model without touching the video translation cache', async () => {
    ai.complete.mockResolvedValue({
      text: ' thử ',
      model: model.id,
      usage: null,
    });

    await expect(lookupGlossWithAi('try')).resolves.toBe('thử');

    expect(ai.complete).toHaveBeenCalledTimes(1);
    expect(ai.complete).toHaveBeenCalledWith(
      provider,
      expect.objectContaining({
        apiKey: 'secret',
        model,
        effort: 'low',
        sessionId: 'session',
      }),
    );
    expect(cache.translateWithAiCache).not.toHaveBeenCalled();
    expect(cache.translateBatchWithAiCache).not.toHaveBeenCalled();
  });

  it('reports a missing key instead of calling the provider', async () => {
    storage.getAiKey.mockResolvedValue(null);

    await expect(lookupGlossWithAi('try')).rejects.toMatchObject({
      kind: 'not-configured',
    });
    expect(ai.complete).not.toHaveBeenCalled();
  });
});
