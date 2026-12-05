/**
 * On-device gloss port shared by the panel and page lookup paths (#93).
 *
 * `Translator` is a window API, so the side panel and content scripts each run
 * their own client. The availability check never starts a model download: only
 * an exact `available` may translate.
 */

import { LookupGlossError } from '@/lib/lookup';
import {
  readOnDeviceTranslation,
  sharedTranslatorClient,
  writeOnDeviceTranslation,
  type TranslatorAvailability,
} from '@/lib/translation';

export type OnDeviceGloss = {
  client: ReturnType<typeof sharedTranslatorClient>;
  availability: TranslatorAvailability;
};

export async function readOnDeviceGloss(): Promise<OnDeviceGloss> {
  const client = sharedTranslatorClient();
  if (client === null) {
    return { client: null, availability: 'unavailable' };
  }
  try {
    return { client, availability: await client.availability() };
  } catch {
    return { client: null, availability: 'unavailable' };
  }
}

export async function translateOnDeviceGloss(
  gloss: OnDeviceGloss,
  text: string,
): Promise<string> {
  if (gloss.client === null || gloss.availability !== 'available') {
    throw new LookupGlossError('failed');
  }

  const cached = readOnDeviceTranslation(text);
  if (cached !== undefined) {
    return cached;
  }

  try {
    const translated = await gloss.client.translate(text);
    writeOnDeviceTranslation(text, translated);
    return translated;
  } catch {
    throw new LookupGlossError('failed');
  }
}
