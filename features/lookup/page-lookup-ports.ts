/**
 * Content-script lookup ports (#93).
 *
 * A page content script cannot fetch the dictionary under a strict host CSP and
 * cannot read the AI key at all. The background owns both the dictionary relay
 * and the AI gloss; on-device translation runs here because `Translator` is a
 * window API. The ordering still comes from the shared pure resolver.
 */

import {
  LookupError,
  LookupGlossError,
  isLookupAiGlossResponse,
  isLookupDictionaryResponse,
  lookupText,
  resolveLookupGlossPlan,
  type LookupAiGlossRequest,
  type LookupDictionary,
  type LookupDictionaryRequest,
  type LookupResult,
  type LookupTextOptions,
} from '@/lib/lookup';
import type { PageLookupSettings } from '@/lib/lookup-settings';
import {
  readOnDeviceTranslation,
  sharedTranslatorClient,
  writeOnDeviceTranslation,
  type TranslatorAvailability,
} from '@/lib/translation';

async function dictionaryViaBackground(text: string): Promise<LookupDictionary> {
  const request: LookupDictionaryRequest = {
    type: 'LOOKUP_DICTIONARY',
    text,
  };
  let response: unknown;
  try {
    response = await chrome.runtime.sendMessage(request);
  } catch {
    throw new LookupError('network');
  }
  if (!isLookupDictionaryResponse(response)) {
    throw new LookupError('failed');
  }
  if (!response.ok) {
    throw new LookupError(response.error);
  }
  return response.dictionary;
}

async function aiGlossViaBackground(text: string): Promise<string> {
  const request: LookupAiGlossRequest = { type: 'LOOKUP_AI_GLOSS', text };
  let response: unknown;
  try {
    response = await chrome.runtime.sendMessage(request);
  } catch {
    throw new LookupGlossError('failed');
  }
  if (!isLookupAiGlossResponse(response)) {
    throw new LookupGlossError('failed');
  }
  if (!response.ok) {
    throw new LookupGlossError(response.error);
  }
  return response.translation;
}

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

/**
 * Full lookup for the page-wide overlay and the page subtitle strip. The
 * content script already owns the selection; only the user-chosen text leaves
 * it, and only when lookup actually runs.
 */
export async function lookupForPage(
  text: string,
  settings: PageLookupSettings,
): Promise<LookupResult> {
  const client = sharedTranslatorClient();
  const availability = await onDeviceAvailability(client);
  const plan = resolveLookupGlossPlan({
    translationEnabled: settings.translationEnabled,
    source: settings.translationSource,
    preferAiOverOnDevice: settings.preferAiOverOnDevice,
    onDeviceAvailable: availability === 'available',
  });

  const translate: LookupTextOptions['translate'] = async (source, value) => {
    if (source === 'ai') {
      return aiGlossViaBackground(value);
    }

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
  };

  return lookupText(text, {
    plan,
    dictionary: dictionaryViaBackground,
    translate,
    // The page script has no AI model catalog; key the cache by the effective
    // source controls so a source switch re-runs the gloss.
    cacheKey:
      plan.primary === 'ai'
        ? [
            settings.translationEnabled,
            settings.translationSource,
            settings.preferAiOverOnDevice,
          ].join('|')
        : undefined,
  });
}
