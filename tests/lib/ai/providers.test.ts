import { describe, expect, it } from 'vitest';

import {
  AI_PROVIDERS,
  MANUAL_AI_PROVIDER,
  OPENCODE_GO_PROVIDER,
  manualAiModel,
  manualAiRequestConfig,
  resolveAiProvider,
} from '@/lib/ai';

describe('resolveAiProvider', () => {
  it('lists the manual provider beside OpenCode Go', () => {
    expect(AI_PROVIDERS.map((provider) => provider.id)).toEqual([
      'opencode-go',
      'manual',
    ]);
  });

  it('injects the saved manual base URL', () => {
    const provider = resolveAiProvider({
      aiProvider: 'manual',
      aiManualBaseUrl: '  https://api.example.com/v1  ',
    });

    expect(provider).toMatchObject({
      id: MANUAL_AI_PROVIDER.id,
      label: 'Tự cấu hình (OpenAI-compatible)',
      chatBaseUrl: 'https://api.example.com/v1',
      requiresKey: false,
    });
    expect(provider.usageUrl).toBeUndefined();
  });

  it('has no base URL until the learner saves one', () => {
    expect(resolveAiProvider({ aiProvider: 'manual' }).chatBaseUrl).toBe('');
  });

  it('falls back to OpenCode Go for a stale provider id', () => {
    expect(resolveAiProvider({ aiProvider: 'retired' }).id).toBe(
      OPENCODE_GO_PROVIDER.id,
    );
  });

  it('builds a manual request with an optional key and no effort', () => {
    const provider = resolveAiProvider({
      aiProvider: 'manual',
      aiManualBaseUrl: 'https://api.example.com/v1',
    });

    expect(manualAiRequestConfig(provider, ' local-model ', '')).toMatchObject({
      provider: { chatBaseUrl: 'https://api.example.com/v1' },
      model: { id: 'local-model', efforts: [] },
      effort: '',
      apiKey: '',
    });
    expect(manualAiRequestConfig(provider, 'local-model', ' key ')).toMatchObject({
      apiKey: ' key ',
    });
  });

  it('refuses a manual request without an endpoint or model', () => {
    const provider = resolveAiProvider({ aiProvider: 'manual' });
    expect(manualAiRequestConfig(provider, 'model', null)).toBeNull();
    expect(
      manualAiRequestConfig(
        resolveAiProvider({
          aiProvider: 'manual',
          aiManualBaseUrl: 'https://api.example.com/v1',
        }),
        '   ',
        null,
      ),
    ).toBeNull();
    expect(
      manualAiRequestConfig(OPENCODE_GO_PROVIDER, 'model', null),
    ).toBeNull();
  });

  it('builds a manual model with no effort capability', () => {
    const provider = resolveAiProvider({
      aiProvider: 'manual',
      aiManualBaseUrl: 'http://localhost:1234/v1',
    });
    const model = manualAiModel(provider, 'local-model');

    expect(model).toMatchObject({
      id: 'local-model',
      providerId: 'manual',
      efforts: [],
      baseUrl: 'http://localhost:1234/v1',
    });
  });
});
