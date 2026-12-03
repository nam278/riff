/**
 * Background-side AI translation for the standalone page subtitle (v1.12).
 *
 * The content script can neither read the API key nor reliably reach the
 * provider under YouTube's CSP, so the background owns these requests. It
 * reuses the panel's prompt/cache seam: the current sentence is a single
 * request and up to three prefetched rows share one bounded batch. The key
 * never leaves storage.
 */

import { AI_REQUEST_TIMEOUT_MS } from '@/features/ai/constants';
import {
  flushAiTranslationWrites,
  translateBatchWithAiCache,
  translateWithAiCache,
} from '@/features/translation/ai-translation-cache';
import {
  createAiSessionId,
  getAiProvider,
  listModels,
  OPENCODE_GO_PROVIDER,
  resolveAiEffort,
  resolveAiModel,
  type AiModel,
  type AiProvider,
} from '@/lib/ai';
import type { PageSubtitleAiBatchTarget } from '@/lib/page-subtitle';
import { getRiffStorage } from '@/lib/storage';

const CATALOG_TTL_MS = 5 * 60 * 1000;
const sessionId = createAiSessionId();

let catalog: {
  providerId: string;
  models: AiModel[];
  at: number;
} | null = null;

async function readCatalog(provider: AiProvider): Promise<AiModel[]> {
  if (
    catalog !== null &&
    catalog.providerId === provider.id &&
    Date.now() - catalog.at < CATALOG_TTL_MS
  ) {
    return catalog.models;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);
  try {
    const models = await listModels(provider, fetch, controller.signal);
    catalog = { providerId: provider.id, models, at: Date.now() };
    return models;
  } catch {
    // The catalog is optional; a manual model still has the provider base URL.
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

type PageSubtitleAiConfig = {
  provider: AiProvider;
  model: AiModel;
  effort: string;
  apiKey: string;
};

/** Resolve the key/model/effort once for a single or batch request. */
async function resolvePageSubtitleAiConfig(): Promise<PageSubtitleAiConfig | null> {
  const storage = getRiffStorage();
  const index = await storage.getIndex();
  const provider =
    getAiProvider(index.settings.aiProvider) ?? OPENCODE_GO_PROVIDER;

  const apiKey = await storage.getAiKey(provider.id);
  if (apiKey === null) {
    return null;
  }

  const models = await readCatalog(provider);
  const model = resolveAiModel(provider, models, index.settings.aiModel);
  if (model === null) {
    return null;
  }

  return {
    provider,
    model,
    effort: resolveAiEffort(model, index.settings.aiEffort),
    apiKey,
  };
}

/**
 * Translate one subtitle sentence with the learner's AI provider/model/effort.
 * Returns null when no key/model is configured or the model returns no text;
 * errors are left to the caller so a failed request never falls back silently
 * to a different translation source.
 */
export async function translatePageSubtitleWithAi(
  videoId: string,
  text: string,
  context: string,
): Promise<string | null> {
  const config = await resolvePageSubtitleAiConfig();
  if (config === null) {
    return null;
  }

  const translation = await translateWithAiCache({
    videoId,
    ...config,
    sessionId,
    text,
    context,
  });

  // The service worker can be killed between requests; persist right away
  // instead of relying on the panel's debounce.
  await flushAiTranslationWrites();
  return translation;
}

/**
 * Translate the next few subtitle sentences in one request. The cache helper
 * fills cached lines and asks the provider only for the rest; a failed batch
 * falls back to single requests. A partial result returns null so the content
 * script can run its own sequential fallback.
 */
export async function translatePageSubtitleBatchWithAi(
  videoId: string,
  targets: readonly PageSubtitleAiBatchTarget[],
): Promise<string[] | null> {
  const config = await resolvePageSubtitleAiConfig();
  if (config === null) {
    return null;
  }

  const translations = await translateBatchWithAiCache({
    videoId,
    ...config,
    sessionId,
    targets,
  });
  await flushAiTranslationWrites();
  if (translations.some((translation) => translation === null)) {
    return null;
  }
  return translations as string[];
}
