/**
 * Background-side AI translation for the standalone page subtitle (v1.12).
 *
 * The content script can neither read the API key nor reliably reach the
 * provider under YouTube's CSP, so the background owns this one request. It
 * reuses the panel's prompt/cache seam and only ever receives the current
 * sentence text; the key never leaves storage.
 */

import { AI_REQUEST_TIMEOUT_MS } from '@/features/ai/constants';
import {
  flushAiTranslationWrites,
  translateWithAiCache,
} from '@/features/translation/ai-translation-cache';
import {
  createAiSessionId,
  DEFAULT_AI_MODEL_ID,
  getAiProvider,
  listModels,
  manualAiModel,
  type AiModel,
  type AiProvider,
} from '@/lib/ai';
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

/**
 * Translate one subtitle sentence with the learner's AI provider/model/effort.
 * Returns null when no key/model is configured or the model returns no text;
 * errors are left to the caller so a failed request never falls back silently
 * to a different translation source.
 */
export async function translatePageSubtitleWithAi(
  videoId: string,
  text: string,
): Promise<string | null> {
  const storage = getRiffStorage();
  const index = await storage.getIndex();
  const provider = getAiProvider(index.settings.aiProvider);
  if (provider === null) {
    return null;
  }

  const apiKey = await storage.getAiKey(provider.id);
  if (apiKey === null) {
    return null;
  }

  const models = await readCatalog(provider);
  const model =
    models.find((candidate) => candidate.id === index.settings.aiModel) ??
    manualAiModel(provider, index.settings.aiModel) ??
    manualAiModel(provider, DEFAULT_AI_MODEL_ID);
  if (model === null) {
    return null;
  }

  const effort = model.efforts.includes(index.settings.aiEffort)
    ? index.settings.aiEffort
    : '';

  const translation = await translateWithAiCache({
    videoId,
    provider,
    model,
    effort,
    apiKey,
    sessionId,
    text,
  });

  // The service worker can be killed between requests; persist right away
  // instead of relying on the panel's debounce.
  await flushAiTranslationWrites();
  return translation;
}
