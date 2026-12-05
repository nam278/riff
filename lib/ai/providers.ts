/**
 * Provider presets for the shared AI adapter (issue #32).
 *
 * Adding a provider is data, not a new client: fill in its catalog, chat base
 * URL and optional usage endpoint. OpenCode Go is the first preset; Console,
 * Codex, OpenAI or a local server can follow without touching consumers.
 */

import type { AiModel, AiProvider } from './types';

export const DEFAULT_AI_MODEL_ID = 'deepseek-v4.1-flash';
export const DEFAULT_AI_EFFORT = 'low';

export const OPENCODE_GO_PROVIDER: AiProvider = {
  id: 'opencode-go',
  label: 'OpenCode Go',
  modelsUrl: 'https://opencode.ai/inference/go/v1/models',
  chatBaseUrl: 'https://opencode.ai/inference/go/openai/v1',
  usageUrl: 'https://opencode.ai/inference/go/v1/usage',
  sessionHeader: 'x-opencode-session',
  // DeepSeek's native API accepts `none` to disable thinking, but the catalog
  // only advertises low/high/max. Keep the fast off level available in Riff.
  reasoningOffModels: ['deepseek-v4.1-flash', 'deepseek-v4-pro'],
  note: 'Dịch vụ này dành cho traffic coding-agent; dịch nhiều có thể chạm giới hạn.',
  requiresKey: true,
};

/**
 * Learner-configured OpenAI-compatible endpoint (issue #94). The base URL is
 * not a preset value: `resolveAiProvider` fills it from settings, and the
 * catalog/usage endpoints stay absent. The key is optional for local servers.
 */
export const MANUAL_AI_PROVIDER: AiProvider = {
  id: 'manual',
  label: 'Tự cấu hình (OpenAI-compatible)',
  modelsUrl: '',
  chatBaseUrl: '',
  requiresKey: false,
  note:
    'Text chỉ đi tới endpoint bạn cấu hình; key (nếu có) gửi dạng Bearer và chỉ lưu trên máy.',
};

export const AI_PROVIDERS: readonly AiProvider[] = [
  OPENCODE_GO_PROVIDER,
  MANUAL_AI_PROVIDER,
];

export const DEFAULT_AI_PROVIDER_ID = OPENCODE_GO_PROVIDER.id;

export function getAiProvider(providerId: string): AiProvider | null {
  return AI_PROVIDERS.find((provider) => provider.id === providerId) ?? null;
}

export type AiProviderSettings = {
  aiProvider: string;
  aiManualBaseUrl?: string;
};

/**
 * Resolve the stored provider id, injecting the manual base URL. Unknown ids
 * keep falling back to OpenCode Go so a stale profile still has a provider.
 */
export function resolveAiProvider(settings: AiProviderSettings): AiProvider {
  if (settings.aiProvider === MANUAL_AI_PROVIDER.id) {
    return {
      ...MANUAL_AI_PROVIDER,
      chatBaseUrl: settings.aiManualBaseUrl?.trim() ?? '',
    };
  }
  return getAiProvider(settings.aiProvider) ?? OPENCODE_GO_PROVIDER;
}

/**
 * Prefer the known cheap/fast default when the catalog still has it; otherwise
 * keep the provider's first chat model so the UI always has a usable value.
 */
export function pickDefaultModel(
  models: readonly AiModel[],
): AiModel | null {
  return (
    models.find((model) => model.id === DEFAULT_AI_MODEL_ID) ??
    models[0] ??
    null
  );
}

/**
 * Prefer `low` for translation; otherwise keep the first level that still
 * thinks. `none` is an explicit speed choice, never a silent fallback when a
 * model (e.g. DeepSeek V4 Pro) has no `low`.
 */
export function pickDefaultEffort(model: AiModel | null): string {
  if (model === null || model.efforts.length === 0) {
    return '';
  }
  if (model.efforts.includes(DEFAULT_AI_EFFORT)) {
    return DEFAULT_AI_EFFORT;
  }
  return model.efforts.find((effort) => effort !== 'none') ?? model.efforts[0] ?? '';
}

/**
 * A model ID typed by hand when the catalog is unavailable. It uses the
 * provider's fallback chat URL and sends no effort because capabilities are
 * unknown.
 */
export function manualAiModel(
  provider: AiProvider,
  modelId: string,
): AiModel | null {
  const id = modelId.trim();
  if (id.length === 0) {
    return null;
  }
  return {
    id,
    name: id,
    providerId: provider.id,
    efforts: [],
    baseUrl: provider.chatBaseUrl,
    inputPrice: null,
    outputPrice: null,
  };
}

/**
 * Request config for the manual provider. Unlike the catalog path there is no
 * effort or model lookup: the learner's Model ID and base URL are the config,
 * and the key may be empty for a local server.
 */
export function manualAiRequestConfig(
  provider: AiProvider,
  modelId: string,
  apiKey: string | null,
): {
  provider: AiProvider;
  model: AiModel;
  effort: '';
  apiKey: string;
} | null {
  if (provider.id !== MANUAL_AI_PROVIDER.id) {
    return null;
  }
  const baseUrl = provider.chatBaseUrl.trim();
  const model = manualAiModel({ ...provider, chatBaseUrl: baseUrl }, modelId);
  if (baseUrl.length === 0 || model === null) {
    return null;
  }
  return { provider: { ...provider, chatBaseUrl: baseUrl }, model, effort: '', apiKey: apiKey ?? '' };
}

/**
 * Resolve the stored model id against the live catalog, keeping a manual model
 * usable when the catalog is unavailable.
 */
export function resolveAiModel(
  provider: AiProvider,
  models: readonly AiModel[],
  modelId: string,
): AiModel | null {
  return (
    models.find((candidate) => candidate.id === modelId) ??
    manualAiModel(provider, modelId) ??
    manualAiModel(provider, DEFAULT_AI_MODEL_ID)
  );
}

/** Use the stored effort only when the resolved model advertises it. */
export function resolveAiEffort(model: AiModel, effort: string): string {
  return model.efforts.includes(effort) ? effort : '';
}
