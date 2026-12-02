/**
 * Shared AI adapter types (issue #32).
 *
 * Provider-agnostic: no Chrome, React, translation or drill types. Features
 * own their prompts and copy; the adapter only speaks OpenAI-compatible chat.
 */

export type AiProvider = {
  id: string;
  label: string;
  /** Public model catalog endpoint; does not need the API key. */
  modelsUrl: string;
  /** Fallback chat base URL when a model does not publish its own. */
  chatBaseUrl: string;
  /** Optional remaining-usage endpoint, provider-specific. */
  usageUrl?: string;
  /** Header used for routing/prompt-cache affinity, when the provider needs it. */
  sessionHeader?: string;
  /**
   * Models that accept `reasoning_effort: "none"` even though their catalog
   * omits it. Enables an explicit "off" level for latency-sensitive features.
   */
  reasoningOffModels?: readonly string[];
  /** Provider-specific disclosure or policy line shown in Settings. */
  note?: string;
  requiresKey: boolean;
};

export type AiModel = {
  id: string;
  name: string;
  providerId: string;
  /** Reasoning levels the model accepts, in provider order. */
  efforts: string[];
  /** Base URL ending in `/v1`; the client appends `/chat/completions`. */
  baseUrl: string;
  /** USD per 1M tokens, when the catalog reports it. */
  inputPrice: number | null;
  outputPrice: number | null;
};

export type AiMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export const AI_FAILURE_KINDS = [
  'not-configured',
  'unauthorized',
  'forbidden',
  'rate-limited',
  'no-model',
  'server',
  'network',
  'empty',
  'failed',
] as const;

export type AiFailureKind = (typeof AI_FAILURE_KINDS)[number];

/** Normalised adapter failure; features map `kind` to their own copy. */
export class AiError extends Error {
  readonly kind: AiFailureKind;
  readonly status: number | null;

  constructor(
    kind: AiFailureKind,
    message: string = kind,
    status: number | null = null,
  ) {
    super(message);
    this.name = 'AiError';
    this.kind = kind;
    this.status = status;
  }
}

export function isAiFailureKind(value: unknown): value is AiFailureKind {
  return (
    typeof value === 'string' &&
    (AI_FAILURE_KINDS as readonly string[]).includes(value)
  );
}

/** Normalise adapter failures for UI copy; unknown errors are `failed`. */
export function aiFailureKind(error: unknown): AiFailureKind {
  return error instanceof AiError ? error.kind : 'failed';
}

export type AiUsage = {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
};

export type AiCompletion = {
  text: string;
  model: string;
  usage: AiUsage | null;
};

export type AiUsageMeter = {
  status: 'ok' | 'rate-limited';
  percent: number;
  resetsAt: string | null;
};

export type AiUsageSnapshot = {
  rolling: AiUsageMeter | null;
  weekly: AiUsageMeter | null;
  monthly: AiUsageMeter | null;
};

export type AiCompleteInput = {
  apiKey: string;
  model: AiModel;
  effort?: string | null;
  messages: AiMessage[];
  /** Stable per-conversation id; the client creates one when omitted. */
  sessionId?: string;
  signal?: AbortSignal;
};

export type AiFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;
