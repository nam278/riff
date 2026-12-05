/**
 * Side-panel lookup orchestration (#93).
 *
 * The panel can reach the dictionary, the browser Translator and the AI
 * provider directly. Ordering still comes from the shared pure resolver; the
 * on-device and AI transports are shared with the page path so both produce
 * the same source/result for the same input.
 */

import type { AiConfig, AiRequestConfig } from '@/features/ai/hooks/useAiConfig';
import { requestAiGloss } from '@/features/lookup/ai-gloss';
import {
  readOnDeviceGloss,
  translateOnDeviceGloss,
} from '@/features/lookup/on-device-gloss';
import {
  LookupGlossError,
  lookupText,
  resolveLookupGlossPlan,
  type LookupResult,
} from '@/lib/lookup';
import type { TranslationSource } from '@/lib/translation';

export type PanelLookupSettings = {
  translationEnabled: boolean;
  translationSource: TranslationSource;
  preferAiOverOnDevice: boolean;
};

export function createPanelLookup(
  settings: PanelLookupSettings,
  ai: AiConfig,
): (text: string) => Promise<LookupResult> {
  return async (text: string) => {
    const gloss = await readOnDeviceGloss();
    const plan = resolveLookupGlossPlan({
      translationEnabled: settings.translationEnabled,
      source: settings.translationSource,
      preferAiOverOnDevice: settings.preferAiOverOnDevice,
      onDeviceAvailable: gloss.availability === 'available',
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
          return translateOnDeviceGloss(gloss, value);
        }

        const config = await readAiConfig();
        if (config === null) {
          throw new LookupGlossError('not-configured');
        }
        return requestAiGloss({
          ...config,
          sessionId: ai.sessionId,
          text: value,
        });
      },
    });
  };
}
