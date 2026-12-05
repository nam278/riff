/**
 * External English word/phrase lookup (issue #28, revised by #93). Pure fetch +
 * parse so the side panel only renders results and Vitest can mock `fetch`
 * without Chrome.
 *
 * `dictionaryapi.dev` supplies English definitions and phonetics for a single
 * word. The Vietnamese gloss comes from the browser's on-device Translator, or
 * from the learner's explicit/preferred AI source; lookup has no second public
 * dictionary host.
 */

import type { TranslationSource } from './translation';

export const MAX_LOOKUP_LENGTH = 80;

const DICTIONARY_ENDPOINT = 'https://api.dictionaryapi.dev/api/v2/entries/en';
const REQUEST_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 60 * 60 * 1000;

export type LookupDefinition = {
  partOfSpeech: string;
  definition: string;
  example: string | null;
};

export type LookupGlossSource = 'ai' | 'on-device' | 'none';

export type LookupGlossHint =
  | 'ai-missing-key'
  | 'ai-failed'
  | 'on-device-unavailable'
  | 'on-device-failed';

/** Viewport rect of the selection, in page coordinates. */
export type LookupAnchor = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** UI state shared by the panel hook and the lookup card. */
export type LookupState =
  | { status: 'idle' }
  | { status: 'preview'; text: string; anchor: LookupAnchor }
  | { status: 'loading'; text: string; anchor: LookupAnchor }
  | {
      status: 'ready';
      text: string;
      anchor: LookupAnchor;
      result: LookupResult;
    }
  | {
      status: 'error';
      text: string;
      anchor: LookupAnchor;
      error: LookupErrorCode;
    };

/** Persisted lookup controls, in the shape the settings dialog consumes. */
export type LookupPreference = {
  enabled: boolean;
  selection: boolean;
  doubleClick: boolean;
  autoOpen: boolean;
  page: boolean;
  setEnabled: (enabled: boolean) => void;
  setSelection: (enabled: boolean) => void;
  setDoubleClick: (enabled: boolean) => void;
  setAutoOpen: (enabled: boolean) => void;
  setPage: (enabled: boolean) => void;
};

export type LookupResult = {
  /** Normalised text that was looked up. */
  text: string;
  translation: string | null;
  phonetic: string | null;
  definitions: LookupDefinition[];
  glossSource: LookupGlossSource;
  /** Actionable reason when the preferred gloss source was skipped/failed. */
  glossHint: LookupGlossHint | null;
  /** `auto` + Ưu tiên AI attempted AI before landing on on-device. */
  aiFallback: boolean;
};

export type LookupDictionary = {
  text: string;
  phonetic: string | null;
  definitions: LookupDefinition[];
};

export type LookupErrorCode =
  | 'empty'
  | 'not-found'
  | 'network'
  | 'rate-limit'
  | 'failed';

export type LookupGlossFailure = 'not-configured' | 'failed';

/**
 * The lookup orchestrator owns ordering and result shape; the host adapter
 * throws this when the AI/on-device port could not translate. `not-configured`
 * is reserved for a missing AI key so the card can point at Settings.
 */
export class LookupGlossError extends Error {
  readonly kind: LookupGlossFailure;

  constructor(kind: LookupGlossFailure = 'failed', message: string = kind) {
    super(message);
    this.name = 'LookupGlossError';
    this.kind = kind;
  }
}

/**
 * Which gloss source may run. AI is only ever chosen by an explicit AI source
 * or by `auto` + Ưu tiên AI; every other case uses on-device and never starts
 * a model download. The caller checks `Translator.availability()` first and
 * passes only an exact `available` as true.
 */
export type LookupGlossPlan = {
  primary: LookupGlossSource;
  /** Only `auto` + Ưu tiên AI falls back after an AI failure. */
  fallback: 'on-device' | null;
  hint: LookupGlossHint | null;
};

export function resolveLookupGlossPlan(input: {
  translationEnabled: boolean;
  source: TranslationSource;
  preferAiOverOnDevice: boolean;
  onDeviceAvailable: boolean;
}): LookupGlossPlan {
  // Lookup defaults to the local translator even when transcript translation
  // is off: it never leaves the device. AI still requires the Dịch toggle so
  // turning translation off can never trigger a silent outbound request.
  if (input.translationEnabled && input.source === 'ai') {
    return { primary: 'ai', fallback: null, hint: null };
  }

  if (
    input.translationEnabled &&
    input.source === 'auto' &&
    input.preferAiOverOnDevice
  ) {
    return {
      primary: 'ai',
      fallback: input.onDeviceAvailable ? 'on-device' : null,
      hint: null,
    };
  }

  if (input.onDeviceAvailable) {
    return { primary: 'on-device', fallback: null, hint: null };
  }

  return {
    primary: 'none',
    fallback: null,
    hint: 'on-device-unavailable',
  };
}

/**
 * Page lookups are relayed through the background because a content script's
 * `fetch` inherits the host page's CSP (`connect-src`). Keeping the request
 * shape here lets both ends share one guard.
 */
export type LookupDictionaryRequest = { type: 'LOOKUP_DICTIONARY'; text: string };

export type LookupDictionaryResponse =
  | { ok: true; dictionary: LookupDictionary }
  | { ok: false; error: LookupErrorCode };

/** AI gloss for page/content-script lookups; the key stays in the background. */
export type LookupAiGlossRequest = { type: 'LOOKUP_AI_GLOSS'; text: string };

export type LookupAiGlossResponse =
  | { ok: true; translation: string }
  | { ok: false; error: LookupGlossFailure };

const LOOKUP_ERROR_CODES = new Set<LookupErrorCode>([
  'empty',
  'not-found',
  'network',
  'rate-limit',
  'failed',
]);

const LOOKUP_GLOSS_HINTS = new Set<LookupGlossHint>([
  'ai-missing-key',
  'ai-failed',
  'on-device-unavailable',
  'on-device-failed',
]);

const LOOKUP_GLOSS_SOURCES = new Set<LookupGlossSource>([
  'ai',
  'on-device',
  'none',
]);

export class LookupError extends Error {
  readonly code: LookupErrorCode;

  constructor(code: LookupErrorCode, message: string = code) {
    super(message);
    this.name = 'LookupError';
    this.code = code;
  }
}

const TRIM_PUNCTUATION =
  /^[\s"'“”‘’()[\]{}.,!?;:—–-]+|[\s"'“”‘’()[\]{}.,!?;:—–-]+$/g;
const SINGLE_WORD = /^[A-Za-z]+(?:['’-][A-Za-z]+)*$/;

/** Collapse whitespace and trim surrounding punctuation without eating hyphens. */
export function normalizeLookupText(raw: string): string {
  return raw.replace(/\s+/g, ' ').replace(TRIM_PUNCTUATION, '').trim();
}

export function isLookupTextValid(text: string): boolean {
  return text.length > 0 && text.length <= MAX_LOOKUP_LENGTH;
}

/** "don't" and "well-known" count as one word; "give it a try" does not. */
export function isSingleWord(text: string): boolean {
  return SINGLE_WORD.test(text);
}

type DictionaryCacheEntry = { at: number; dictionary: LookupDictionary };
const dictionaryCache = new Map<string, DictionaryCacheEntry>();

type ResultCacheEntry = { at: number; result: LookupResult };
const resultCache = new Map<string, ResultCacheEntry>();

/** Tests call this between cases; the panel keeps results for the session. */
export function clearLookupCache(): void {
  dictionaryCache.clear();
  resultCache.clear();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

export function isLookupDictionaryRequest(
  value: unknown,
): value is LookupDictionaryRequest {
  return (
    isRecord(value) &&
    value.type === 'LOOKUP_DICTIONARY' &&
    typeof value.text === 'string'
  );
}

export function isLookupDictionaryResponse(
  value: unknown,
): value is LookupDictionaryResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return isLookupDictionary(value.dictionary);
  }
  return (
    value.ok === false &&
    typeof value.error === 'string' &&
    LOOKUP_ERROR_CODES.has(value.error as LookupErrorCode)
  );
}

export function isLookupAiGlossRequest(
  value: unknown,
): value is LookupAiGlossRequest {
  return (
    isRecord(value) &&
    value.type === 'LOOKUP_AI_GLOSS' &&
    typeof value.text === 'string'
  );
}

export function isLookupAiGlossResponse(
  value: unknown,
): value is LookupAiGlossResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return typeof value.translation === 'string' && value.translation.length > 0;
  }
  return (
    value.ok === false &&
    (value.error === 'not-configured' || value.error === 'failed')
  );
}

export function isLookupResult(value: unknown): value is LookupResult {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.text === 'string' &&
    (value.translation === null || typeof value.translation === 'string') &&
    (value.phonetic === null || typeof value.phonetic === 'string') &&
    typeof value.aiFallback === 'boolean' &&
    typeof value.glossSource === 'string' &&
    LOOKUP_GLOSS_SOURCES.has(value.glossSource as LookupGlossSource) &&
    (value.glossHint === null ||
      (typeof value.glossHint === 'string' &&
        LOOKUP_GLOSS_HINTS.has(value.glossHint as LookupGlossHint))) &&
    Array.isArray(value.definitions) &&
    value.definitions.every(
      (definition) =>
        isRecord(definition) &&
        typeof definition.partOfSpeech === 'string' &&
        typeof definition.definition === 'string' &&
        (definition.example === null ||
          typeof definition.example === 'string'),
    )
  );
}

function isLookupDictionary(value: unknown): value is LookupDictionary {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.text === 'string' &&
    (value.phonetic === null || typeof value.phonetic === 'string') &&
    Array.isArray(value.definitions) &&
    value.definitions.every(
      (definition) =>
        isRecord(definition) &&
        typeof definition.partOfSpeech === 'string' &&
        typeof definition.definition === 'string' &&
        (definition.example === null ||
          typeof definition.example === 'string'),
    )
  );
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, { signal: controller.signal });
  } catch (error) {
    throw new LookupError(
      'network',
      error instanceof Error ? error.message : 'network',
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 404) {
    throw new LookupError('not-found');
  }
  if (response.status === 429) {
    throw new LookupError('rate-limit');
  }
  if (!response.ok) {
    throw new LookupError('failed', `HTTP ${response.status}`);
  }

  try {
    return await response.json();
  } catch {
    throw new LookupError('failed', 'invalid-json');
  }
}

type DictionaryMeaning = {
  partOfSpeech: string;
  definitions: LookupDefinition[];
};

type DictionaryEntry = {
  phonetic: string | null;
  meanings: DictionaryMeaning[];
};

function parseDictionary(payload: unknown): DictionaryEntry {
  const entries = Array.isArray(payload) ? payload : [];
  const entry = entries.find(isRecord);
  if (!entry) {
    throw new LookupError('not-found');
  }

  let phonetic =
    typeof entry.phonetic === 'string' && entry.phonetic.trim().length > 0
      ? entry.phonetic.trim()
      : null;
  const phonetics = Array.isArray(entry.phonetics) ? entry.phonetics : [];
  for (const item of phonetics) {
    if (!isRecord(item)) {
      continue;
    }
    if (!phonetic && typeof item.text === 'string' && item.text.trim()) {
      phonetic = item.text.trim();
    }
  }

  const meanings: DictionaryMeaning[] = [];
  const rawMeanings = Array.isArray(entry.meanings) ? entry.meanings : [];
  for (const rawMeaning of rawMeanings) {
    if (!isRecord(rawMeaning)) {
      continue;
    }
    const partOfSpeech =
      typeof rawMeaning.partOfSpeech === 'string'
        ? rawMeaning.partOfSpeech.trim()
        : '';
    const rawDefinitions = Array.isArray(rawMeaning.definitions)
      ? rawMeaning.definitions
      : [];
    const definitions: LookupDefinition[] = [];
    for (const rawDefinition of rawDefinitions) {
      if (!isRecord(rawDefinition)) {
        continue;
      }
      const definition =
        typeof rawDefinition.definition === 'string'
          ? rawDefinition.definition.trim()
          : '';
      if (!definition) {
        continue;
      }
      definitions.push({
        partOfSpeech: partOfSpeech || 'khác',
        definition,
        example:
          typeof rawDefinition.example === 'string' &&
          rawDefinition.example.trim().length > 0
            ? rawDefinition.example.trim()
            : null,
      });
      if (definitions.length >= 2) {
        break;
      }
    }
    if (definitions.length > 0) {
      meanings.push({ partOfSpeech: partOfSpeech || 'khác', definitions });
    }
    if (meanings.length >= 3) {
      break;
    }
  }

  return {
    phonetic,
    meanings,
  };
}

function flattenDefinitions(entry: DictionaryEntry): LookupDefinition[] {
  return entry.meanings.flatMap((meaning) => meaning.definitions).slice(0, 6);
}

/**
 * Fetch English definitions only. Phrases and dictionary misses return an empty
 * dictionary instead of throwing so the gloss (or its actionable hint) can
 * still be shown; transport/quota errors still throw for the card's retry.
 * The content-script path calls this through the background; the panel calls it
 * directly.
 */
export async function lookupDictionary(raw: string): Promise<LookupDictionary> {
  const text = normalizeLookupText(raw);
  if (!text) {
    throw new LookupError('empty');
  }
  if (!isLookupTextValid(text)) {
    throw new LookupError('failed', 'too-long');
  }

  const cached = dictionaryCache.get(text);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.dictionary;
  }

  if (!isSingleWord(text)) {
    const dictionary: LookupDictionary = {
      text,
      phonetic: null,
      definitions: [],
    };
    dictionaryCache.set(text, { at: Date.now(), dictionary });
    return dictionary;
  }

  let dictionary: LookupDictionary;
  try {
    const entry = parseDictionary(
      await fetchJson(`${DICTIONARY_ENDPOINT}/${encodeURIComponent(text)}`),
    );
    dictionary = {
      text,
      phonetic: entry.phonetic,
      definitions: flattenDefinitions(entry),
    };
  } catch (error) {
    if (error instanceof LookupError && error.code === 'not-found') {
      dictionary = { text, phonetic: null, definitions: [] };
    } else {
      throw error;
    }
  }

  dictionaryCache.set(text, { at: Date.now(), dictionary });
  return dictionary;
}

async function resolveGloss(
  text: string,
  plan: LookupGlossPlan,
  translate: (
    source: 'ai' | 'on-device',
    text: string,
  ) => Promise<string>,
): Promise<{
  translation: string | null;
  source: LookupGlossSource;
  hint: LookupGlossHint | null;
  aiFallback: boolean;
}> {
  if (plan.primary === 'none') {
    return {
      translation: null,
      source: 'none',
      hint: plan.hint,
      aiFallback: false,
    };
  }

  if (plan.primary === 'on-device') {
    try {
      return {
        translation: await translate('on-device', text),
        source: 'on-device',
        hint: plan.hint,
        aiFallback: false,
      };
    } catch {
      return {
        translation: null,
        source: 'none',
        hint: 'on-device-failed',
        aiFallback: false,
      };
    }
  }

  try {
    return {
      translation: await translate('ai', text),
      source: 'ai',
      hint: null,
      aiFallback: false,
    };
  } catch (error) {
    const kind = error instanceof LookupGlossError ? error.kind : 'failed';
    const hint: LookupGlossHint =
      kind === 'not-configured' ? 'ai-missing-key' : 'ai-failed';

    if (plan.fallback === 'on-device') {
      try {
        return {
          translation: await translate('on-device', text),
          source: 'on-device',
          hint,
          aiFallback: true,
        };
      } catch {
        return {
          translation: null,
          source: 'none',
          hint,
          aiFallback: true,
        };
      }
    }

    return {
      translation: null,
      source: 'none',
      hint,
      aiFallback: false,
    };
  }
}

export type LookupTextOptions = {
  plan: LookupGlossPlan;
  translate: (
    source: 'ai' | 'on-device',
    text: string,
  ) => Promise<string>;
  /** Content-script lookups relay the dictionary fetch through the background. */
  dictionary?: (text: string) => Promise<LookupDictionary>;
  /** Optional provider/model identity so a config change does not reuse AI. */
  cacheKey?: string;
};

/**
 * Look up a word or phrase. English definitions come from the dictionary; the
 * Vietnamese gloss follows `plan` (AI / on-device / none). A dictionary miss
 * is soft so the gloss hint still renders; a transport error is thrown only
 * when there is no gloss to show.
 */
export async function lookupText(
  raw: string,
  options: LookupTextOptions,
): Promise<LookupResult> {
  const text = normalizeLookupText(raw);
  if (!text) {
    throw new LookupError('empty');
  }
  if (!isLookupTextValid(text)) {
    throw new LookupError('failed', 'too-long');
  }

  const cacheKey = [
    text,
    options.plan.primary,
    options.plan.fallback ?? '',
    options.plan.hint ?? '',
    options.cacheKey ?? '',
  ].join('\u0000');
  const cached = resultCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.result;
  }

  const dictionaryPort = options.dictionary ?? lookupDictionary;
  const [dictionaryOutcome, gloss] = await Promise.all([
    dictionaryPort(text).then(
      (dictionary) => ({ ok: true as const, dictionary }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    resolveGloss(text, options.plan, options.translate),
  ]);

  if (!dictionaryOutcome.ok && gloss.translation === null) {
    throw dictionaryOutcome.error instanceof LookupError
      ? dictionaryOutcome.error
      : new LookupError('failed');
  }

  const dictionary = dictionaryOutcome.ok
    ? dictionaryOutcome.dictionary
    : { text, phonetic: null, definitions: [] };

  const result: LookupResult = {
    text,
    translation: gloss.translation,
    phonetic: dictionary.phonetic,
    definitions: dictionary.definitions,
    glossSource: gloss.source,
    glossHint: gloss.hint,
    aiFallback: gloss.aiFallback,
  };

  // A no-gloss result must not survive the learner adding a key or enabling
  // on-device later in the same session; the next lookup should try again.
  if (result.translation !== null) {
    resultCache.set(cacheKey, { at: Date.now(), result });
  }
  return result;
}
