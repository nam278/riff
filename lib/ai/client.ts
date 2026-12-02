/**
 * OpenAI-compatible AI client shared by Riff features (issue #32).
 *
 * Pure TypeScript: `fetch` is injected so Vitest can exercise model parsing,
 * request building, response extraction and error mapping without Chrome.
 * The adapter knows nothing about translation prompts or UI copy.
 */

import type {
  AiCompleteInput,
  AiCompletion,
  AiFailureKind,
  AiFetch,
  AiModel,
  AiProvider,
  AiUsage,
  AiUsageMeter,
  AiUsageSnapshot,
} from './types';
import { AiError } from './types';

const JSON_HEADERS = { Accept: 'application/json' } as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function trimmed(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim();
  return text.length > 0 ? text : null;
}

function payloadMessage(payload: unknown): string | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  const error = payload.error;
  if (typeof error === 'string') {
    return error;
  }
  if (isRecord(error)) {
    const message = trimmed(error.message);
    if (message !== null) {
      return message;
    }
  }
  return trimmed(payload.message) ?? undefined;
}

function failureForStatus(status: number): AiFailureKind {
  if (status === 401) {
    return 'unauthorized';
  }
  if (status === 402 || status === 403) {
    return 'forbidden';
  }
  if (status === 404) {
    return 'no-model';
  }
  if (status === 429) {
    return 'rate-limited';
  }
  if (status >= 500) {
    return 'server';
  }
  return 'failed';
}

export function aiErrorForStatus(
  status: number,
  message?: string,
): AiError {
  return new AiError(
    failureForStatus(status),
    message ?? `HTTP ${status}`,
    status,
  );
}

/** Abort is the caller's control flow, not a provider failure. */
export function isAiAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    if (isAiAbortError(error)) {
      throw error;
    }
    return null;
  }
}

/**
 * Shared transport rules: network failures become `network`, provider statuses
 * keep their mapping, and aborts stay caller control flow.
 */
async function requestJson(
  fetchImpl: AiFetch,
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(url, { ...init, signal });
  } catch (error) {
    if (isAiAbortError(error)) {
      throw error;
    }
    throw new AiError('network', 'Network request failed');
  }

  const payload = await readJson(response);
  if (!response.ok) {
    throw aiErrorForStatus(response.status, payloadMessage(payload));
  }
  return payload;
}

/** Opaque per-conversation routing id; never derived from video metadata. */
export function createAiSessionId(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `riff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function priceOf(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (isRecord(value)) {
    return numberOrNull(value.price);
  }
  return null;
}

/**
 * Keep chat models that can return text, and use the model's own chat base URL
 * when the catalog publishes one. Non-chat entries are ignored rather than
 * shown in the translation model picker.
 */
export function parseAiModels(
  provider: AiProvider,
  payload: unknown,
): AiModel[] {
  const data = isRecord(payload) ? payload.data : null;
  if (!Array.isArray(data)) {
    return [];
  }

  const models: AiModel[] = [];
  for (const raw of data) {
    if (!isRecord(raw)) {
      continue;
    }
    if (raw.type !== 'chat') {
      continue;
    }
    const id = trimmed(raw.id);
    if (id === null) {
      continue;
    }

    const modalities = isRecord(raw.modalities) ? raw.modalities : null;
    const outputs =
      modalities !== null && Array.isArray(modalities.output)
        ? modalities.output
        : null;
    if (outputs !== null && !outputs.includes('text')) {
      continue;
    }

    const capabilities = isRecord(raw.capabilities) ? raw.capabilities : null;
    const reasoning =
      capabilities !== null && isRecord(capabilities.reasoning)
        ? capabilities.reasoning
        : null;
    const catalogEfforts =
      reasoning !== null && Array.isArray(reasoning.effort)
        ? [
            ...new Set(
              reasoning.effort.filter(
                (effort): effort is string =>
                  typeof effort === 'string' && effort.trim().length > 0,
              ),
            ),
          ]
        : [];
    const efforts =
      catalogEfforts.length > 0 &&
      provider.reasoningOffModels?.includes(id) === true &&
      !catalogEfforts.includes('none')
        ? ['none', ...catalogEfforts]
        : catalogEfforts;

    const api = isRecord(raw.api) ? raw.api : null;
    const chat =
      api !== null && isRecord(api['chat-completions'])
        ? api['chat-completions']
        : null;
    const baseUrl =
      trimmed(chat?.base_url)?.replace(/\/+$/, '') ?? provider.chatBaseUrl;

    const cost = isRecord(raw.cost) ? raw.cost : null;
    const textCost =
      cost !== null && isRecord(cost.text) ? cost.text : null;

    models.push({
      id,
      name: trimmed(raw.name) ?? id,
      providerId: provider.id,
      efforts,
      baseUrl,
      inputPrice: textCost === null ? null : priceOf(textCost.input),
      outputPrice: textCost === null ? null : priceOf(textCost.output),
    });
  }

  return models;
}

export type AiChatRequest = {
  url: string;
  body: Record<string, unknown>;
};

/**
 * `effort` is only sent when the catalog says the model accepts it; an unknown
 * level would be rejected by the provider instead of silently downgraded.
 */
export function buildAiChatRequest(input: {
  model: AiModel;
  effort?: string | null;
  messages: AiCompleteInput['messages'];
}): AiChatRequest {
  const body: Record<string, unknown> = {
    model: input.model.id,
    messages: input.messages,
    stream: false,
  };
  if (
    input.effort !== undefined &&
    input.effort !== null &&
    input.model.efforts.includes(input.effort)
  ) {
    body.reasoning_effort = input.effort;
  }
  const baseUrl = input.model.baseUrl.replace(/\/+$/, '');
  return { url: `${baseUrl}/chat/completions`, body };
}

export function extractAiText(payload: unknown): string | null {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) {
    return null;
  }
  const first = payload.choices[0];
  if (!isRecord(first) || !isRecord(first.message)) {
    return null;
  }
  const content = first.message.content;
  if (typeof content === 'string') {
    return trimmed(content);
  }
  if (Array.isArray(content)) {
    const text = content
      .map((part) => {
        if (typeof part === 'string') {
          return part;
        }
        return isRecord(part) && typeof part.text === 'string'
          ? part.text
          : '';
      })
      .join('')
      .trim();
    return text.length > 0 ? text : null;
  }
  return null;
}

export function extractAiUsage(payload: unknown): AiUsage | null {
  if (!isRecord(payload) || !isRecord(payload.usage)) {
    return null;
  }
  const usage = payload.usage;
  const inputTokens = numberOrNull(
    usage.prompt_tokens ?? usage.input_tokens,
  );
  const outputTokens = numberOrNull(
    usage.completion_tokens ?? usage.output_tokens,
  );
  const totalTokens =
    numberOrNull(usage.total_tokens) ??
    (inputTokens !== null && outputTokens !== null
      ? inputTokens + outputTokens
      : null);
  if (
    inputTokens === null &&
    outputTokens === null &&
    totalTokens === null
  ) {
    return null;
  }
  return { inputTokens, outputTokens, totalTokens };
}

export function parseAiUsageSnapshot(payload: unknown): AiUsageSnapshot {
  const usage =
    isRecord(payload) && isRecord(payload.usage) ? payload.usage : null;
  const meter = (raw: unknown): AiUsageMeter | null => {
    if (!isRecord(raw)) {
      return null;
    }
    return {
      status: raw.status === 'rate-limited' ? 'rate-limited' : 'ok',
      percent: clamp(numberOrNull(raw.percent) ?? 0, 0, 100),
      resetsAt:
        typeof raw.resetsAt === 'string' ? raw.resetsAt : null,
    };
  };
  return {
    rolling: meter(usage?.rolling),
    weekly: meter(usage?.weekly),
    monthly: meter(usage?.monthly),
  };
}

export async function listModels(
  provider: AiProvider,
  fetchImpl: AiFetch = fetch,
  signal?: AbortSignal,
): Promise<AiModel[]> {
  const payload = await requestJson(
    fetchImpl,
    provider.modelsUrl,
    { headers: JSON_HEADERS },
    signal,
  );
  return parseAiModels(provider, payload);
}

export async function complete(
  provider: AiProvider,
  input: AiCompleteInput,
  fetchImpl: AiFetch = fetch,
): Promise<AiCompletion> {
  const apiKey = input.apiKey.trim();
  if (provider.requiresKey && apiKey.length === 0) {
    throw new AiError('not-configured', 'API key is not configured');
  }
  if (input.model.id.trim().length === 0) {
    throw new AiError('no-model', 'No model is selected');
  }

  const { url, body } = buildAiChatRequest(input);
  const headers: Record<string, string> = {
    ...JSON_HEADERS,
    'Content-Type': 'application/json',
  };
  if (apiKey.length > 0) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (provider.sessionHeader !== undefined) {
    const sessionId = input.sessionId?.trim();
    headers[provider.sessionHeader] =
      sessionId !== undefined && sessionId.length > 0
        ? sessionId
        : createAiSessionId();
  }

  const payload = await requestJson(
    fetchImpl,
    url,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    },
    input.signal,
  );

  const text = extractAiText(payload);
  if (text === null) {
    throw new AiError('empty', 'The provider returned no text');
  }

  return {
    text,
    model: input.model.id,
    usage: extractAiUsage(payload),
  };
}

export async function getUsage(
  provider: AiProvider,
  apiKey: string,
  fetchImpl: AiFetch = fetch,
  signal?: AbortSignal,
): Promise<AiUsageSnapshot | null> {
  const usageUrl = provider.usageUrl;
  if (usageUrl === undefined) {
    return null;
  }
  const key = apiKey.trim();
  if (key.length === 0) {
    throw new AiError('not-configured', 'API key is not configured');
  }

  const payload = await requestJson(
    fetchImpl,
    usageUrl,
    {
      headers: {
        ...JSON_HEADERS,
        Authorization: `Bearer ${key}`,
      },
    },
    signal,
  );
  return parseAiUsageSnapshot(payload);
}
