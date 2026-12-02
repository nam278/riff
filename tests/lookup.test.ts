import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LookupError,
  clearLookupCache,
  isLookupRequest,
  isLookupResponse,
  isLookupTextValid,
  isSingleWord,
  lookupText,
  normalizeLookupText,
} from '../lib/lookup';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function dictionaryPayload() {
  return [
    {
      word: 'try',
      phonetic: '/traɪ/',
      phonetics: [{ text: '/traɪ/' }],
      meanings: [
        {
          partOfSpeech: 'verb',
          definitions: [
            { definition: 'make an attempt', example: 'try again' },
            { definition: 'test something' },
          ],
        },
        {
          partOfSpeech: 'noun',
          definitions: [{ definition: 'an attempt' }],
        },
      ],
    },
  ];
}

function translationPayload(text: string) {
  return {
    responseData: { translatedText: text, match: 0.9 },
    responseStatus: 200,
    quotaFinished: false,
  };
}

describe('normalizeLookupText', () => {
  it('collapses whitespace and trims surrounding punctuation', () => {
    expect(normalizeLookupText('  "give   it a try."  ')).toBe('give it a try');
    expect(normalizeLookupText('(word)')).toBe('word');
    expect(normalizeLookupText('well-known')).toBe('well-known');
    expect(normalizeLookupText("don't")).toBe("don't");
  });

  it('enforces the lookup length limits', () => {
    expect(isLookupTextValid('')).toBe(false);
    expect(isLookupTextValid('word')).toBe(true);
    expect(isLookupTextValid('a'.repeat(80))).toBe(true);
    expect(isLookupTextValid('a'.repeat(81))).toBe(false);
  });

  it('distinguishes words from phrases', () => {
    expect(isSingleWord('try')).toBe(true);
    expect(isSingleWord("don't")).toBe(true);
    expect(isSingleWord('well-known')).toBe(true);
    expect(isSingleWord('give it a try')).toBe(false);
  });
});

describe('lookupText', () => {
  beforeEach(() => {
    clearLookupCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearLookupCache();
  });

  it('combines dictionary details with the Vietnamese translation for a word', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('dictionaryapi.dev')) {
        return Promise.resolve(jsonResponse(dictionaryPayload()));
      }
      return Promise.resolve(jsonResponse(translationPayload('thử')));
    });

    const result = await lookupText('  Try. ');

    expect(result).toMatchObject({
      text: 'Try',
      translation: 'thử',
      phonetic: '/traɪ/',
      source: 'dictionary+translation',
    });
    expect(result.definitions).toHaveLength(3);
    expect(result.definitions[0]).toEqual({
      partOfSpeech: 'verb',
      definition: 'make an attempt',
      example: 'try again',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('api.dictionaryapi.dev'),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('api.mymemory.translated.net'),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('uses translation only for phrases', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(translationPayload('thử xem'))),
    );

    const result = await lookupText('give it a try');

    expect(result).toEqual({
      text: 'give it a try',
      translation: 'thử xem',
      phonetic: null,
      definitions: [],
      source: 'translation',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the translation when the dictionary has no entry', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('dictionaryapi.dev')) {
        return Promise.resolve(jsonResponse({ title: 'Not Found' }, 404));
      }
      return Promise.resolve(jsonResponse(translationPayload('thử')));
    });

    const result = await lookupText('try');

    expect(result).toMatchObject({
      translation: 'thử',
      definitions: [],
      phonetic: null,
      source: 'translation',
    });
  });

  it('keeps dictionary details when translation fails', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('dictionaryapi.dev')) {
        return Promise.resolve(jsonResponse(dictionaryPayload()));
      }
      return Promise.resolve(jsonResponse({}, 500));
    });

    const result = await lookupText('try');

    expect(result).toMatchObject({
      translation: null,
      phonetic: '/traɪ/',
      source: 'dictionary',
    });
    expect(result.definitions.length).toBeGreaterThan(0);
  });

  it('rejects when both providers fail', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('dictionaryapi.dev')) {
        return Promise.resolve(jsonResponse({}, 500));
      }
      return Promise.resolve(jsonResponse({ responseStatus: 429 }, 429));
    });

    await expect(lookupText('try')).rejects.toMatchObject({
      code: 'rate-limit',
    });
    await expect(lookupText('try')).rejects.toBeInstanceOf(LookupError);
  });

  it('detects the MyMemory daily-quota warning', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('dictionaryapi.dev')) {
        return Promise.resolve(jsonResponse({}, 404));
      }
      return Promise.resolve(
        jsonResponse({
          responseData: {
            translatedText:
              'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY',
          },
          responseStatus: 200,
        }),
      );
    });

    await expect(lookupText('try')).rejects.toMatchObject({
      code: 'rate-limit',
    });
  });

  it('rejects an empty or too-long selection before fetching', async () => {
    await expect(lookupText('   ')).rejects.toMatchObject({ code: 'empty' });
    await expect(lookupText('a'.repeat(81))).rejects.toMatchObject({
      code: 'failed',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('caches successful lookups for the session', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('dictionaryapi.dev')) {
        return Promise.resolve(jsonResponse(dictionaryPayload()));
      }
      return Promise.resolve(jsonResponse(translationPayload('thử')));
    });

    await lookupText('try');
    await lookupText('try');

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('lookup bridge messages', () => {
  it('accepts only well-formed requests', () => {
    expect(isLookupRequest({ type: 'LOOKUP_TEXT', text: 'try' })).toBe(true);
    expect(isLookupRequest({ type: 'LOOKUP_TEXT' })).toBe(false);
    expect(isLookupRequest({ type: 'GET_LOOKUP_SETTINGS' })).toBe(false);
  });

  it('guards results from the background relay', () => {
    expect(
      isLookupResponse({
        ok: true,
        result: {
          text: 'try',
          translation: 'thử',
          phonetic: '/traɪ/',
          definitions: [
            {
              partOfSpeech: 'verb',
              definition: 'make an attempt',
              example: 'try again',
            },
          ],
          source: 'dictionary+translation',
        },
      }),
    ).toBe(true);
    expect(
      isLookupResponse({
        ok: true,
        result: { text: 'try', definitions: [] },
      }),
    ).toBe(false);
    expect(isLookupResponse({ ok: false, error: 'rate-limit' })).toBe(true);
    expect(isLookupResponse({ ok: false, error: 'boom' })).toBe(false);
  });
});
