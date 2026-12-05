import { describe, expect, it } from 'vitest';

import {
  aiSettingsView,
  resolveAiSelection,
} from '@/features/ai/settings-view';
import type { AiModel } from '@/lib/ai';

function model(overrides: Partial<AiModel> = {}): AiModel {
  return {
    id: 'deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    providerId: 'opencode-go',
    efforts: ['low', 'high', 'max'],
    baseUrl: 'https://opencode.ai/inference/go/openai/v1',
    inputPrice: 0.15,
    outputPrice: 0.6,
    ...overrides,
  };
}

const MODELS = [
  model(),
  model({ id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', efforts: ['high', 'max'] }),
  model({ id: 'plain-model', name: 'Plain', efforts: [] }),
];

describe('resolveAiSelection', () => {
  it('picks the default model and effort when none is saved', () => {
    expect(
      resolveAiSelection({ models: MODELS, modelId: '', effort: '' }),
    ).toEqual({ modelId: 'deepseek-v4.1-flash', effort: 'low' });
  });

  it('keeps a saved model and supported effort', () => {
    expect(
      resolveAiSelection({
        models: MODELS,
        modelId: 'deepseek-v4-pro',
        effort: 'max',
      }),
    ).toEqual({ modelId: 'deepseek-v4-pro', effort: 'max' });
  });

  it('moves to the first supported effort when the saved one is gone', () => {
    expect(
      resolveAiSelection({
        models: MODELS,
        modelId: 'deepseek-v4-pro',
        effort: 'low',
      }),
    ).toEqual({ modelId: 'deepseek-v4-pro', effort: 'high' });
  });

  it('does not silently choose off when the saved low is gone', () => {
    const pro = model({
      id: 'deepseek-v4-pro',
      efforts: ['none', 'high', 'max'],
    });
    expect(
      resolveAiSelection({
        models: [pro],
        modelId: 'deepseek-v4-pro',
        effort: 'low',
      }),
    ).toEqual({ modelId: 'deepseek-v4-pro', effort: 'high' });
  });

  it('clears effort for models without reasoning', () => {
    expect(
      resolveAiSelection({
        models: MODELS,
        modelId: 'plain-model',
        effort: 'low',
      }),
    ).toEqual({ modelId: 'plain-model', effort: '' });
  });

  it('keeps a manual model ID but sends no effort', () => {
    expect(
      resolveAiSelection({
        models: MODELS,
        modelId: '  custom-model  ',
        effort: 'low',
      }),
    ).toEqual({ modelId: 'custom-model', effort: '' });
  });

  it('falls back to the first catalog model when the default is missing', () => {
    const fallback = model({
      id: 'another-model',
      efforts: ['high'],
    });
    expect(
      resolveAiSelection({ models: [fallback], modelId: '', effort: '' }),
    ).toEqual({ modelId: 'another-model', effort: 'high' });
  });
});

describe('aiSettingsView', () => {
  it('hides catalog, usage and effort for the manual provider', () => {
    expect(
      aiSettingsView({
        isManual: true,
        modelsStatus: 'ready',
        modelCount: 0,
        effortCount: 0,
      }),
    ).toEqual({
      showCatalog: false,
      showModelIdInput: false,
      showUsage: false,
      showEffort: false,
    });
  });

  it('shows the catalog and usage for OpenCode with models', () => {
    expect(
      aiSettingsView({
        isManual: false,
        modelsStatus: 'ready',
        modelCount: 3,
        effortCount: 4,
      }),
    ).toEqual({
      showCatalog: true,
      showModelIdInput: false,
      showUsage: true,
      showEffort: true,
    });
  });

  it('offers a manual model ID when the catalog is empty or failed', () => {
    for (const modelsStatus of ['ready', 'error'] as const) {
      expect(
        aiSettingsView({
          isManual: false,
          modelsStatus,
          modelCount: 0,
          effortCount: 0,
        }),
      ).toMatchObject({ showModelIdInput: true, showCatalog: true });
    }
  });
});
