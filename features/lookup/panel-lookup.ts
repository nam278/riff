/**
 * Side-panel lookup orchestration (#93).
 *
 * The panel can reach the dictionary, the browser Translator and the AI
 * provider directly. Ordering still comes from the shared pure resolver, and
 * the AI request uses the same EN→VI prompt as riff translation without
 * touching its per-video cache.
 */

import {
  buildAiTranslationMessages,
  normalizeAiTranslation,
} from '@/features/translation/ai-translation';
import { aiFailureKind, complete } from '@/lib/ai';
import {
  LookupGlossError,
  lookupText,
  resolveLookupGlossPlan,
  type LookupResult,
} from '@/lib/lookup';
import {
  readOnDeviceTranslation,
  sharedTranslatorClient,
  writeOnDeviceTranslation,
  type TranslatorAvailability,
  type TranslationSource,
} from '@/lib/translation';

import type { AiConfig, AiRequestConfig } from '../ai/hooks/useAiConfig';

export type PanelLookupSettings = {
  translationEnabled: boolean;
  translationSource: TranslationSource;
  preferAiOverOnDevice: boolean;
};

/** Resolve availability without ever starting an on-device model download. */
async function onDeviceAvailability(
  client: ReturnType<typeof sharedTranslatorClient>,
): Promise<TranslatorAvailability> {
  if (client === null) {
    return 'unavailable';
  }
  try {
    return await client.availability();
  } catch {
    return 'unavailable';
  }
}

export function createPanelLookup(
  settings: PanelLookupSettings,
  ai: AiConfig,
): (text: string) => Promise<LookupResult> {
  return async (text: string) => {
    const client = sharedTranslatorClient();
    const availability = await onDeviceAvailability(client);
    const plan = resolveLookupGlossPlan({
      translationEnabled: settings.translationEnabled,
      source: settings.translationSource,
      preferAiOverOnDevice: settings.preferAiOverOnDevice,
      onDeviceAvailable: availability === 'available',
    });

    let configPromise: Promise<AiRequestConfig | null> | null = null;
    const readAiConfig = (): Promise<AiRequestConfig | null> => {
      if (configPromise === null) {
        configPromise = ai.getRequestConfig();
      }
      return configPromise;
    };

    return lookupText(text, {
      plan,
      // Provider/model/effort/key changes bump the panel revision so a cached
      // AI gloss never outlives the config that produced it.
      cacheKey: plan.primary === 'ai' ? `ai:${ai.revision}` : undefined,
      translate: async (source, value) => {
        if (source === 'on-device') {
          if (client === null || availability !== 'available') {
            throw new LookupGlossError('failed');
          }
          const cached = readOnDeviceTranslation(value);
          if (cached !== undefined) {
            return cached;
          }
          try {
            const translated = await client.translate(value);
            writeOnDeviceTranslation(value, translated);
            return translated;
          } catch {
            throw new LookupGlossError('failed');
          }
        }

        const config = await readAiConfig();
        if (config === null) {
          throw new LookupGlossError('not-configured');
        }
        try {
          const completion = await complete(config.provider, {
            apiKey: config.apiKey,
            model: config.model,
            effort: config.effort,
            messages: buildAiTranslationMessages(value),
            sessionId: ai.sessionId,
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
            aiFailureKind(error) === 'not-configured'
              ? 'not-configured'
              : 'failed',
          );
        }
      },
    });
  };
}
