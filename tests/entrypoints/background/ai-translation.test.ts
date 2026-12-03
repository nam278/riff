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
  createAiSessionId: () => 'session',
  getAiProvider: ai.getProvider,
  listModels: ai.listModels,
  resolveAiModel: () => ai.model,
  resolveAiEffort: () => 'low',
}));

import {
  translatePageSubtitleBatchWithAi,
  translatePageSubtitleWithAi,
} from '@/entrypoints/background/ai-translation';

const targets = [
  { text: 'Hello.', context: '' },
  { text: 'Next.', context: 'Hello.' },
];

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
