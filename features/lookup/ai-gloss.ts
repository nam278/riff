/**
 * AI gloss transport shared by the side panel and the background (#93).
 *
 * Both callers use the same EN→VI prompt and failure mapping; only the config
 * source differs (panel hook vs. background storage). Lookup never touches the
 * per-video translation cache.
 */

import {
  buildAiTranslationMessages,
  normalizeAiTranslation,
} from '@/features/translation/ai-translation';
import { aiFailureKind, complete } from '@/lib/ai';
import { LookupGlossError } from '@/lib/lookup';
import type { AiModel, AiProvider } from '@/lib/ai';

export type AiGlossRequest = {
  provider: AiProvider;
  model: AiModel;
  effort: string;
  apiKey: string;
  sessionId: string;
  text: string;
};

export async function requestAiGloss(input: AiGlossRequest): Promise<string> {
  try {
    const completion = await complete(input.provider, {
      apiKey: input.apiKey,
      model: input.model,
      effort: input.effort,
      messages: buildAiTranslationMessages(input.text),
      sessionId: input.sessionId,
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
