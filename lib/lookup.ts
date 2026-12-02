/**
 * External English word/phrase lookup (issue #28). Pure fetch + parse so the
 * side panel only renders results and Vitest can mock `fetch` without Chrome.
 *
 * Word lookups combine Free Dictionary API (definitions, phonetics) with
 * MyMemory (Vietnamese gloss). Phrases only use MyMemory. Neither needs a key
 * or a backend. Pronunciation stays on-device via the browser's speech
 * synthesis; dictionary audio URLs are not used.
 */

export const MAX_LOOKUP_LENGTH = 80;

const DICTIONARY_ENDPOINT = 'https://api.dictionaryapi.dev/api/v2/entries/en';
const TRANSLATION_ENDPOINT = 'https://api.mymemory.translated.net/get';
const REQUEST_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 60 * 60 * 1000;

export type LookupDefinition = {
  partOfSpeech: string;
  definition: string;
  example: string | null;
};

export type LookupSource = 'dictionary+translation' | 'dictionary' | 'translation';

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
  source: LookupSource;
};

export type LookupErrorCode =
  | 'empty'
  | 'not-found'
  | 'network'
  | 'rate-limit'
  | 'failed';

/**
 * Page lookups are relayed through the background because a content script's
 * `fetch` inherits the host page's CSP (`connect-src`). Keeping the request
 * shape here lets both ends share one guard.
 */
export type LookupRequest = { type: 'LOOKUP_TEXT'; text: string };

export type LookupResponse =
  | { ok: true; result: LookupResult }
  | { ok: false; error: LookupErrorCode };

const LOOKUP_ERROR_CODES = new Set<LookupErrorCode>([
  'empty',
  'not-found',
  'network',
  'rate-limit',
  'failed',
]);

const LOOKUP_SOURCES = new Set<LookupSource>([
  'dictionary+translation',
  'dictionary',
  'translation',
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

type CacheEntry = { at: number; result: LookupResult };
const cache = new Map<string, CacheEntry>();

/** Tests call this between cases; the panel keeps results for the session. */
export function clearLookupCache(): void {
  cache.clear();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

export function isLookupRequest(value: unknown): value is LookupRequest {
  return (
    isRecord(value) &&
    value.type === 'LOOKUP_TEXT' &&
    typeof value.text === 'string'
  );
}

export function isLookupResponse(value: unknown): value is LookupResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return isLookupResult(value.result);
  }
  return (
    value.ok === false &&
    typeof value.error === 'string' &&
    LOOKUP_ERROR_CODES.has(value.error as LookupErrorCode)
  );
}

function isLookupResult(value: unknown): value is LookupResult {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.text === 'string' &&
    (value.translation === null || typeof value.translation === 'string') &&
    (value.phonetic === null || typeof value.phonetic === 'string') &&
    typeof value.source === 'string' &&
    LOOKUP_SOURCES.has(value.source as LookupSource) &&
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

function parseTranslation(payload: unknown): string {
  if (!isRecord(payload)) {
    throw new LookupError('failed', 'invalid-translation');
  }
  if (payload.quotaFinished === true) {
    throw new LookupError('rate-limit');
  }
  const status =
    typeof payload.responseStatus === 'number' ? payload.responseStatus : 200;
  if (status === 429) {
    throw new LookupError('rate-limit');
  }
  if (status >= 400) {
    throw new LookupError('failed', `translation HTTP ${status}`);
  }
  const data = payload.responseData;
  const translated =
    isRecord(data) && typeof data.translatedText === 'string'
      ? data.translatedText.trim()
      : '';
  if (!translated || /^MYMEMORY WARNING/i.test(translated)) {
    throw new LookupError(
      /^MYMEMORY WARNING/i.test(translated) ? 'rate-limit' : 'empty',
    );
  }
  return translated;
}

function flattenDefinitions(entry: DictionaryEntry): LookupDefinition[] {
  return entry.meanings.flatMap((meaning) => meaning.definitions).slice(0, 6);
}

async function translate(text: string): Promise<string> {
  const url = `${TRANSLATION_ENDPOINT}?${new URLSearchParams({
    q: text,
    langpair: 'en|vi',
  })}`;
  return parseTranslation(await fetchJson(url));
}

async function dictionary(text: string): Promise<DictionaryEntry> {
  const url = `${DICTIONARY_ENDPOINT}/${encodeURIComponent(text)}`;
  return parseDictionary(await fetchJson(url));
}

/**
 * Look up a word or phrase. Dictionary failures are soft when a Vietnamese
 * translation is available; translation failures are soft only when the
 * dictionary returned definitions. Throws `LookupError` when there is nothing
 * useful to show.
 */
export async function lookupText(raw: string): Promise<LookupResult> {
  const text = normalizeLookupText(raw);
  if (!text) {
    throw new LookupError('empty');
  }
  if (!isLookupTextValid(text)) {
    throw new LookupError('failed', 'too-long');
  }

  const cached = cache.get(text);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.result;
  }

  let result: LookupResult;

  if (!isSingleWord(text)) {
    const translation = await translate(text);
    result = {
      text,
      translation,
      phonetic: null,
      definitions: [],
      source: 'translation',
    };
  } else {
    const [dictionaryResult, translationResult] = await Promise.allSettled([
      dictionary(text),
      translate(text),
    ]);

    const entry =
      dictionaryResult.status === 'fulfilled' ? dictionaryResult.value : null;
    const translation =
      translationResult.status === 'fulfilled'
        ? translationResult.value
        : null;

    if (!entry && !translation) {
      const error =
        translationResult.status === 'rejected'
          ? translationResult.reason
          : dictionaryResult.status === 'rejected'
            ? dictionaryResult.reason
            : null;
      throw error instanceof LookupError
        ? error
        : new LookupError('failed');
    }

    result = {
      text,
      translation,
      phonetic: entry?.phonetic ?? null,
      definitions: entry ? flattenDefinitions(entry) : [],
      source:
        entry && translation
          ? 'dictionary+translation'
          : entry
            ? 'dictionary'
            : 'translation',
    };
  }

  cache.set(text, { at: Date.now(), result });
  return result;
}
