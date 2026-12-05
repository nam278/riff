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
  aiTranslationCacheKey,
  buildAiTranslationMessages,
  normalizeAiTranslation,
} from '@/features/translation/ai-translation';
import {
  flushAiTranslationWrites,
  translateBatchWithAiCache,
  translateWithAiCache,
} from '@/features/translation/ai-translation-cache';
import {
  aiFailureKind,
  complete,
  createAiSessionId,
  getAiProvider,
  listModels,
  OPENCODE_GO_PROVIDER,
  resolveAiEffort,
  resolveAiModel,
  type AiModel,
  type AiProvider,
} from '@/lib/ai';
import { LookupGlossError } from '@/lib/lookup';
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

type InFlightTranslation = {
  promise: Promise<string | null>;
  resolve: (value: string | null) => void;
};

function createInFlightTranslation(): InFlightTranslation {
  let resolve!: (value: string | null) => void;
  const promise = new Promise<string | null>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/**
 * One promise per v2 cache key, shared by page-subtitle tabs. The background is
 * the only place this can live: the panel calls the provider directly, so
 * panel↔subtitle in-flight dedup stays out of scope. Entries are removed on
 * settle, including failure, so the next request can retry.
 */
const inFlightTranslations = new Map<string, Promise<string | null>>();

function translationKey(
  config: PageSubtitleAiConfig,
  text: string,
  context: string,
): string {
  return aiTranslationCacheKey({
    providerId: config.provider.id,
    modelId: config.model.id,
    effort: config.effort,
    text,
    context,
  });
}

async function translateSingleDeduped(
  videoId: string,
  config: PageSubtitleAiConfig,
  text: string,
  context: string,
): Promise<string | null> {
  const key = translationKey(config, text, context);
  const existing = inFlightTranslations.get(key);
  if (existing !== undefined) {
    return existing;
  }

  const entry = createInFlightTranslation();
  inFlightTranslations.set(key, entry.promise);
  try {
    const translation = await translateWithAiCache({
      videoId,
      ...config,
      sessionId,
      text,
      context,
    });
    entry.resolve(translation);
    return translation;
  } catch (error) {
    entry.resolve(null);
    throw error;
  } finally {
    if (inFlightTranslations.get(key) === entry.promise) {
      inFlightTranslations.delete(key);
    }
  }
}

/**
 * Batch counterpart: lines already requested by another tab join that promise;
 * only the remaining keys go into one batch. A single request for one of those
 * keys joins the batch's per-line promise, so the two seams never double-call
 * the provider.
 */
async function translateBatchDeduped(
  videoId: string,
  config: PageSubtitleAiConfig,
  targets: readonly PageSubtitleAiBatchTarget[],
): Promise<Array<string | null>> {
  const results: Array<string | null> = new Array(targets.length).fill(null);
  const waiters: Array<{ index: number; promise: Promise<string | null> }> = [];
  const owned: Array<{
    index: number;
    key: string;
    entry: InFlightTranslation;
  }> = [];

  targets.forEach((target, index) => {
    const key = translationKey(config, target.text, target.context);
    const existing = inFlightTranslations.get(key);
    if (existing !== undefined) {
      waiters.push({ index, promise: existing });
      return;
    }
    const entry = createInFlightTranslation();
    inFlightTranslations.set(key, entry.promise);
    owned.push({ index, key, entry });
  });

  if (owned.length > 0) {
    try {
      const translations = await translateBatchWithAiCache({
        videoId,
        ...config,
        sessionId,
        targets: owned.map(({ index }) => targets[index]!),
      });
      owned.forEach(({ index, entry }, offset) => {
        const translation = translations[offset] ?? null;
        results[index] = translation;
        entry.resolve(translation);
      });
    } catch {
      owned.forEach(({ index, entry }) => {
        results[index] = null;
        entry.resolve(null);
      });
    } finally {
      owned.forEach(({ key, entry }) => {
        if (inFlightTranslations.get(key) === entry.promise) {
          inFlightTranslations.delete(key);
        }
      });
    }
  }

  await Promise.all(
    waiters.map(async ({ index, promise }) => {
      results[index] = await promise;
    }),
  );
  return results;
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

  const translation = await translateSingleDeduped(
    videoId,
    config,
    text,
    context,
  );

  // The service worker can be killed between requests; persist right away
  // instead of relying on the panel's debounce.
  await flushAiTranslationWrites();
  return translation;
}

/**
 * Translate the next few subtitle sentences in one request. The cache helper
 * fills cached lines and asks the provider only for the rest; this route leaves
 * the per-sentence fallback to the content script. A partial result returns
 * null so the content script can run its own sequential fallback.
 */
export async function translatePageSubtitleBatchWithAi(
  videoId: string,
  targets: readonly PageSubtitleAiBatchTarget[],
): Promise<string[] | null> {
  const config = await resolvePageSubtitleAiConfig();
  if (config === null) {
    return null;
  }

  const translations = await translateBatchDeduped(videoId, config, targets);
  await flushAiTranslationWrites();
  if (translations.some((translation) => translation === null)) {
    return null;
  }
  return translations as string[];
}

/**
 * AI gloss for a word/phrase the learner explicitly looked up (#93). It is a
 * single request with the shared translation prompt and deliberately bypasses
 * the per-video translation cache: lookup has its own session cache and must
 * never read or write video translation entries.
 */
export async function lookupGlossWithAi(text: string): Promise<string> {
  const config = await resolvePageSubtitleAiConfig();
  if (config === null) {
    throw new LookupGlossError('not-configured');
  }

  try {
    const completion = await complete(config.provider, {
      apiKey: config.apiKey,
      model: config.model,
      effort: config.effort,
      messages: buildAiTranslationMessages(text),
      sessionId,
    });
    const translation = normalizeAiTranslation(completion.text);
    if (translation.length === 0) {
      throw new LookupGlossError('failed');
    }
    return translation;
  } catch (error) {
    if (error instanceof LookupGlossError) {
      throw error;
    }
    throw new LookupGlossError(
      aiFailureKind(error) === 'not-configured' ? 'not-configured' : 'failed',
    );
  }
}
