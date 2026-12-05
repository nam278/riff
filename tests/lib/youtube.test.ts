import { describe, expect, it } from 'vitest';

import {
  PARSER_VERSION,
  buildCaptionFetchUrl,
  buildCaptionUrl,
  classifyAvailability,
  decodeHtmlEntities,
  getTrackName,
  hasCaptionPot,
  isCaptionContentType,
  isTrackTranslatable,
  isYouTubeWatchUrl,
  mergeCuesIntoSegments,
  mergeTranslationFlags,
  normalizeRuntimeCaptionTracks,
  parseJson3,
  parseSrv3,
  parseTranscriptBody,
  parseYouTubeUrl,
  selectEnglishTrack,
  selectVietnameseTrack,
  type CaptionCue,
  type CaptionTrack,
} from '@/lib/youtube';
import {
  ASR_JSON3_LONG_DISPLAY_DURATION,
  ASR_JSON3_MISSING_DURATION,
  ASR_JSON3_PREFIX_SHRINK,
  ASR_JSON3_REPEATED_PHRASE,
  ASR_JSON3_REPEATED_PHRASE_NO_DURATION,
  ASR_JSON3_ROLLING,
  ASR_SRV3,
  EMPTY_SRV3,
  MANUAL_SRV3,
} from '@/tests/fixtures/youtube';

const cue = (startMs: number, endMs: number, text: string): CaptionCue => ({
  startMs,
  endMs,
  text,
});

const VIDEO_ID = 'dQw4w9WgXcQ';

describe('parseYouTubeUrl', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${VIDEO_ID}`, null],
    [`https://youtu.be/${VIDEO_ID}`, null],
    [`https://www.youtube.com/shorts/${VIDEO_ID}`, null],
    [`https://www.youtube.com/embed/${VIDEO_ID}`, null],
    [`https://www.youtube.com/live/${VIDEO_ID}`, null],
    [`https://m.youtube.com/watch?v=${VIDEO_ID}`, null],
    [`https://www.youtube.com/watch?v=${VIDEO_ID}&t=1m30s`, 90_000],
    [`https://www.youtube.com/watch?v=${VIDEO_ID}&t=90`, 90_000],
    [`https://youtu.be/${VIDEO_ID}?t=1h2m3s`, 3_723_000],
  ])('parses %s', (url, startMs) => {
    expect(parseYouTubeUrl(url)).toEqual({ videoId: VIDEO_ID, startMs });
  });

  it('rejects non-YouTube hosts, malformed ids, and junk', () => {
    expect(parseYouTubeUrl(`https://example.com/watch?v=${VIDEO_ID}`)).toBeNull();
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=too-short')).toBeNull();
    expect(parseYouTubeUrl('https://www.youtube.com/watch')).toBeNull();
    expect(parseYouTubeUrl('not a url')).toBeNull();
    expect(parseYouTubeUrl('')).toBeNull();
  });
});

describe('isYouTubeWatchUrl', () => {
  it('accepts only /watch on YouTube', () => {
    expect(isYouTubeWatchUrl(`https://www.youtube.com/watch?v=${VIDEO_ID}`)).toBe(
      true,
    );
    expect(
      isYouTubeWatchUrl(
        `https://www.youtube.com/watch?app=desktop&v=${VIDEO_ID}`,
      ),
    ).toBe(true);
    expect(isYouTubeWatchUrl(`/watch?v=${VIDEO_ID}`)).toBe(true);
    expect(isYouTubeWatchUrl(`https://youtube.com/watch?v=${VIDEO_ID}`)).toBe(
      true,
    );
  });

  it('rejects shorts, embeds, the home feed and other hosts', () => {
    expect(isYouTubeWatchUrl(`https://www.youtube.com/shorts/${VIDEO_ID}`)).toBe(
      false,
    );
    expect(isYouTubeWatchUrl(`https://www.youtube.com/embed/${VIDEO_ID}`)).toBe(
      false,
    );
    expect(isYouTubeWatchUrl('https://www.youtube.com/')).toBe(false);
    expect(isYouTubeWatchUrl('https://www.youtube.com/@channel')).toBe(false);
    expect(isYouTubeWatchUrl(`https://youtu.be/${VIDEO_ID}`)).toBe(false);
    expect(isYouTubeWatchUrl(`https://example.com/watch?v=${VIDEO_ID}`)).toBe(
      false,
    );
    expect(isYouTubeWatchUrl('')).toBe(false);
    expect(isYouTubeWatchUrl('not a url')).toBe(false);
  });
});

describe('selectEnglishTrack', () => {
  const manualEn = {
    baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
    languageCode: 'en',
    vssId: '.en',
    name: { simpleText: 'English' },
  } satisfies CaptionTrack;
  const asrEn = {
    baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en&kind=asr',
    languageCode: 'en-US',
    kind: 'asr',
    vssId: 'a.en',
    name: { runs: [{ text: 'English (auto-generated)' }] },
  } satisfies CaptionTrack;
  const spanish = {
    baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=es',
    languageCode: 'es',
    vssId: '.es',
  } satisfies CaptionTrack;

  it('prefers a manual English track over ASR', () => {
    expect(selectEnglishTrack([spanish, asrEn, manualEn])).toEqual({
      track: manualEn,
      kind: 'manual',
    });
  });

  it('falls back to English ASR', () => {
    expect(selectEnglishTrack([spanish, asrEn])).toEqual({
      track: asrEn,
      kind: 'asr',
    });
  });

  it('treats an a.-prefixed vssId as ASR even without kind', () => {
    const implicitAsr = { ...asrEn, kind: undefined };
    expect(selectEnglishTrack([implicitAsr])).toEqual({
      track: implicitAsr,
      kind: 'asr',
    });
  });

  it('returns null when there is no English track', () => {
    expect(selectEnglishTrack([spanish])).toBeNull();
    expect(selectEnglishTrack([])).toBeNull();
    expect(selectEnglishTrack(undefined)).toBeNull();
  });

  it('treats an English track with no kind or vssId as manual', () => {
    const bare = {
      baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
      languageCode: 'en',
    } satisfies CaptionTrack;
    expect(selectEnglishTrack([bare])).toEqual({ track: bare, kind: 'manual' });
  });

  it('keeps list order among manual English tracks (no default signal on timedtext tracks)', () => {
    const manualEnGb = {
      ...manualEn,
      baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en-GB',
      languageCode: 'en-GB',
      vssId: '.en-GB',
    } satisfies CaptionTrack;
    expect(selectEnglishTrack([manualEnGb, manualEn])).toEqual({
      track: manualEnGb,
      kind: 'manual',
    });
  });
});

describe('selectVietnameseTrack', () => {
  const manualVi = {
    baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=vi',
    languageCode: 'vi',
    vssId: '.vi',
    name: { simpleText: 'Tiếng Việt' },
  } satisfies CaptionTrack;
  const asrVi = {
    baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=vi&kind=asr',
    languageCode: 'vi-VN',
    kind: 'asr',
    vssId: 'a.vi',
  } satisfies CaptionTrack;
  const english = {
    baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
    languageCode: 'en',
    vssId: '.en',
  } satisfies CaptionTrack;

  it('prefers a manual Vietnamese track over ASR', () => {
    expect(selectVietnameseTrack([english, asrVi, manualVi])).toEqual({
      track: manualVi,
      kind: 'manual',
    });
  });

  it('falls back to Vietnamese ASR', () => {
    expect(selectVietnameseTrack([english, asrVi])).toEqual({
      track: asrVi,
      kind: 'asr',
    });
  });

  it('returns null when there is no Vietnamese track', () => {
    expect(selectVietnameseTrack([english])).toBeNull();
    expect(selectVietnameseTrack([])).toBeNull();
    expect(selectVietnameseTrack(undefined)).toBeNull();
  });
});

describe('getTrackName', () => {
  it('reads simpleText and runs[0].text', () => {
    expect(getTrackName({ baseUrl: 'x', languageCode: 'en', name: { simpleText: 'English' } })).toBe(
      'English',
    );
    expect(
      getTrackName({
        baseUrl: 'x',
        languageCode: 'en',
        name: { runs: [{ text: 'English (auto-generated)' }] },
      }),
    ).toBe('English (auto-generated)');
    expect(getTrackName({ baseUrl: 'x', languageCode: 'en' })).toBe('');
  });
});

describe('buildCaptionUrl', () => {
  it('resolves a relative baseUrl against youtube.com', () => {
    const url = buildCaptionUrl('/api/timedtext?v=abc&lang=en', 'srv3');
    expect(url).toBe('https://www.youtube.com/api/timedtext?v=abc&lang=en&fmt=srv3');
  });

  it('accepts a slashless relative baseUrl', () => {
    expect(buildCaptionUrl('api/timedtext?v=abc&lang=en')).toBe(
      'https://www.youtube.com/api/timedtext?v=abc&lang=en&fmt=srv3',
    );
  });

  it('decodes escaped ampersands and keeps existing params', () => {
    const url = buildCaptionUrl(
      'https://www.youtube.com/api/timedtext?v=abc&amp;lang=en&amp;pot=xyz',
      'srv3',
    );
    expect(url).toBe('https://www.youtube.com/api/timedtext?v=abc&lang=en&pot=xyz&fmt=srv3');
  });

  it('replaces an existing fmt instead of appending a second one', () => {
    const url = buildCaptionUrl(
      'https://www.youtube.com/api/timedtext?v=abc&fmt=srv3&lang=en',
      'json3',
    );
    expect(url).toBe('https://www.youtube.com/api/timedtext?v=abc&fmt=json3&lang=en');
  });

  it('defaults to srv3 and returns null for unusable input', () => {
    expect(buildCaptionUrl('https://www.youtube.com/api/timedtext?v=abc')).toBe(
      'https://www.youtube.com/api/timedtext?v=abc&fmt=srv3',
    );
    expect(buildCaptionUrl('')).toBeNull();
    expect(buildCaptionUrl('://bad')).toBeNull();
  });
});

describe('normalizeRuntimeCaptionTracks', () => {
  it('maps the runtime url field onto baseUrl and keeps track metadata', () => {
    const tracks = normalizeRuntimeCaptionTracks([
      {
        url: 'https://www.youtube.com/api/timedtext?v=1&lang=en&pot=abc',
        baseUrl: '',
        languageCode: 'en',
        vssId: '.en',
        name: { simpleText: 'English' },
        isTranslatable: true,
      },
    ]);

    expect(tracks).toEqual([
      {
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en&pot=abc',
        languageCode: 'en',
        vssId: '.en',
        name: { simpleText: 'English' },
        isTranslatable: true,
      },
    ]);
    expect('url' in tracks[0]!).toBe(false);
  });

  it('keeps legacy baseUrl tracks and normalizes name.runs', () => {
    expect(
      normalizeRuntimeCaptionTracks([
        {
          baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
          languageCode: 'en',
          kind: 'asr',
          name: { runs: [{ text: 'English (auto-generated)' }, {}] },
        },
      ]),
    ).toEqual([
      {
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
        languageCode: 'en',
        kind: 'asr',
        name: { runs: [{ text: 'English (auto-generated)' }] },
      },
    ]);
  });

  it('drops unusable entries instead of throwing', () => {
    expect(normalizeRuntimeCaptionTracks(null)).toEqual([]);
    expect(normalizeRuntimeCaptionTracks(undefined)).toEqual([]);
    expect(
      normalizeRuntimeCaptionTracks([
        null,
        'not a track',
        {},
        { url: 'https://www.youtube.com/api/timedtext?x=1' },
        { url: 'https://www.youtube.com/api/timedtext?x=1', languageCode: '' },
        42,
      ]),
    ).toEqual([]);
  });
});

describe('hasCaptionPot', () => {
  it('treats a non-empty, non-zero pot as usable', () => {
    expect(
      hasCaptionPot('https://www.youtube.com/api/timedtext?v=1&pot=abc123'),
    ).toBe(true);
  });

  it('rejects missing, empty, zero, and unusable urls', () => {
    expect(hasCaptionPot('https://www.youtube.com/api/timedtext?v=1')).toBe(
      false,
    );
    expect(
      hasCaptionPot('https://www.youtube.com/api/timedtext?v=1&pot='),
    ).toBe(false);
    expect(
      hasCaptionPot('https://www.youtube.com/api/timedtext?v=1&pot=0'),
    ).toBe(false);
    expect(hasCaptionPot('')).toBe(false);
    expect(hasCaptionPot('://bad')).toBe(false);
  });

  it('resolves escaped and relative runtime urls before reading pot', () => {
    expect(
      hasCaptionPot('/api/timedtext?v=1&amp;pot=abc'),
    ).toBe(true);
  });
});

describe('buildCaptionFetchUrl', () => {
  it('keeps pot/potc, forces srv3, and adds the required c=WEB', () => {
    const built = buildCaptionFetchUrl(
      'https://www.youtube.com/api/timedtext?v=1&pot=abc&potc=1&fmt=json3',
    );
    expect(built).not.toBeNull();

    const url = new URL(built!);
    expect(url.searchParams.get('fmt')).toBe('srv3');
    expect(url.searchParams.get('c')).toBe('WEB');
    expect(url.searchParams.get('pot')).toBe('abc');
    expect(url.searchParams.get('potc')).toBe('1');
    expect(url.searchParams.getAll('c')).toEqual(['WEB']);
  });

  it('adds tlang=vi for translated captions', () => {
    const built = buildCaptionFetchUrl(
      'https://www.youtube.com/api/timedtext?v=1&lang=en&pot=abc',
      'srv3',
      'vi',
    );
    expect(built).not.toBeNull();

    const url = new URL(built!);
    expect(url.searchParams.get('lang')).toBe('en');
    expect(url.searchParams.get('tlang')).toBe('vi');
    expect(url.searchParams.getAll('tlang')).toEqual(['vi']);
  });

  it('replaces an existing tlang instead of appending a second one', () => {
    const built = buildCaptionFetchUrl(
      'https://www.youtube.com/api/timedtext?v=1&lang=en&tlang=fr',
      'srv3',
      'vi',
    );
    const url = new URL(built!);
    expect(url.searchParams.getAll('tlang')).toEqual(['vi']);
  });

  it('returns null for unusable input', () => {
    expect(buildCaptionFetchUrl('')).toBeNull();
    expect(buildCaptionFetchUrl('://bad')).toBeNull();
  });
});

describe('mergeTranslationFlags', () => {
  it('fills a missing runtime flag from the matching page track', () => {
    const runtime = [
      {
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en&pot=abc',
        languageCode: 'en',
        vssId: '.en',
      },
    ];
    const page = [
      {
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en',
        languageCode: 'en',
        vssId: '.en',
        isTranslatable: true,
      },
    ];

    expect(mergeTranslationFlags(runtime, page)).toEqual([
      {
        ...runtime[0],
        isTranslatable: true,
      },
    ]);
  });

  it('keeps explicit flags and falls back to language when vssId differs', () => {
    const runtime = [
      {
        baseUrl: 'a',
        languageCode: 'en',
        isTranslatable: false,
      },
      {
        baseUrl: 'b',
        languageCode: 'en-GB',
      },
    ];
    const page = [
      {
        baseUrl: 'c',
        languageCode: 'en-GB',
        isTranslatable: true,
      },
    ];

    expect(mergeTranslationFlags(runtime, page)).toEqual([
      runtime[0],
      { ...runtime[1], isTranslatable: true },
    ]);
  });
});

describe('isTrackTranslatable', () => {
  it('requires an explicit isTranslatable=true', () => {
    expect(
      isTrackTranslatable({
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1',
        languageCode: 'en',
        isTranslatable: true,
      }),
    ).toBe(true);
    expect(
      isTrackTranslatable({
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1',
        languageCode: 'en',
        isTranslatable: false,
      }),
    ).toBe(false);
    expect(
      isTrackTranslatable({
        baseUrl: 'https://www.youtube.com/api/timedtext?v=1',
        languageCode: 'en',
      }),
    ).toBe(false);
  });
});

describe('decodeHtmlEntities', () => {
  it('decodes named and numeric entities once', () => {
    expect(decodeHtmlEntities('rock &amp; roll&#39;s &quot;best&quot; &lt;3')).toBe(
      'rock & roll\'s "best" <3',
    );
    expect(decodeHtmlEntities('A &#x26; B &#38; C')).toBe('A & B & C');
  });
});

describe('isCaptionContentType', () => {
  it.each([
    'text/xml',
    'text/xml; charset=UTF-8',
    'application/xml',
    'APPLICATION/XML',
    'application/json',
    'application/json; charset=utf-8',
    'application/ld+json',
  ])('accepts %s caption bodies', (contentType) => {
    expect(isCaptionContentType(contentType)).toBe(true);
  });

  it.each([
    'text/html',
    'text/plain',
    'application/octet-stream',
    'application/javascript',
    '',
    null,
    undefined,
  ])('rejects %s as a caption body', (contentType) => {
    expect(isCaptionContentType(contentType)).toBe(false);
  });
});

describe('classifyAvailability', () => {
  it('maps live, login, blocked, and missing tracks to the error taxonomy', () => {
    expect(classifyAvailability({ isLive: true })).toBe('live-unsupported');
    expect(classifyAvailability({ playabilityStatus: { status: 'LOGIN_REQUIRED' } })).toBe(
      'login-required',
    );
    expect(classifyAvailability({ playabilityStatus: { status: 'UNPLAYABLE' } })).toBe('blocked');
    expect(classifyAvailability({ trackCount: 0 })).toBe('no-captions');
    expect(classifyAvailability({ trackCount: 2, playabilityStatus: { status: 'OK' } })).toBeNull();
  });
});

describe('PARSER_VERSION', () => {
  it('is a positive integer', () => {
    expect(Number.isInteger(PARSER_VERSION)).toBe(true);
    expect(PARSER_VERSION).toBeGreaterThan(0);
  });
});

describe('parseSrv3', () => {
  it('parses <p t d> cues, skips empty a="1", decodes entities, and ends at next.t', () => {
    expect(parseSrv3(MANUAL_SRV3)).toEqual([
      { startMs: 0, endMs: 1200, text: 'Welcome back.' },
      {
        startMs: 1200,
        endMs: 3500,
        text: "Today we're talking about rock & roll.",
      },
      { startMs: 3500, endMs: 5000, text: 'It changed everything.' },
      { startMs: 5000, endMs: 6800, text: 'Ready?' },
    ]);
  });

  it('uses t+d only for the final cue', () => {
    const [first, second] = parseSrv3(`<p t="100" d="900"><s>one</s></p>
<p t="1000" d="400"><s>two</s></p>`);
    expect(first).toEqual({ startMs: 100, endMs: 1000, text: 'one' });
    expect(second).toEqual({ startMs: 1000, endMs: 1400, text: 'two' });
  });

  it('returns no cues for xml without <p> text', () => {
    expect(parseSrv3(EMPTY_SRV3)).toEqual([]);
  });
});

describe('parseJson3', () => {
  it('skips null/aAppend/header events and dedupes rolling windows', () => {
    expect(parseJson3(ASR_JSON3_ROLLING)).toEqual([
      { startMs: 0, endMs: 1000, text: 'hello' },
      { startMs: 1000, endMs: 2000, text: 'world' },
      { startMs: 2000, endMs: 3000, text: 'how' },
      { startMs: 3000, endMs: 4500, text: 'are you' },
      { startMs: 4500, endMs: 6000, text: 'ready' },
      { startMs: 6000, endMs: 7000, text: 'i am ready' },
    ]);
  });

  it('uses the next start for every non-final cue and a fixed fallback for the final cue', () => {
    expect(parseJson3(ASR_JSON3_LONG_DISPLAY_DURATION)).toEqual([
      { startMs: 0, endMs: 2000, text: 'first' },
      { startMs: 2000, endMs: 3000, text: 'second' },
    ]);
  });

  it('parses events with missing dDurationMs and falls back for the last cue', () => {
    expect(parseJson3(ASR_JSON3_MISSING_DURATION)).toEqual([
      { startMs: 0, endMs: 1500, text: 'no duration' },
      { startMs: 1500, endMs: 3000, text: 'still works' },
      { startMs: 3000, endMs: 4000, text: 'last cue' },
    ]);
  });

  it('keeps an identical phrase repeated after a gap', () => {
    expect(parseJson3(ASR_JSON3_REPEATED_PHRASE)).toEqual([
      { startMs: 0, endMs: 10_000, text: 'we go again' },
      { startMs: 10_000, endMs: 11_000, text: 'we go again' },
    ]);
  });

  it('keeps an identical phrase repeated after a gap when dDurationMs is missing', () => {
    expect(parseJson3(ASR_JSON3_REPEATED_PHRASE_NO_DURATION)).toEqual([
      { startMs: 0, endMs: 10_000, text: 'we go again' },
      { startMs: 10_000, endMs: 11_000, text: 'we go again' },
    ]);
  });

  it('does not re-emit the prefix of a shrinking window', () => {
    expect(parseJson3(ASR_JSON3_PREFIX_SHRINK)).toEqual([
      { startMs: 0, endMs: 2000, text: 'alpha beta gamma' },
      { startMs: 2000, endMs: 3000, text: 'delta' },
    ]);
  });

  it.each(['', 'not json', '{"events":', '{"events":"nope"}', 'null'])(
    'returns no cues instead of throwing for malformed input: %s',
    (body) => {
      expect(() => parseJson3(body)).not.toThrow();
      expect(parseJson3(body)).toEqual([]);
    },
  );
});

describe('parseTranscriptBody', () => {
  it('auto-detects srv3 and returns cues plus merged segments', () => {
    const result = parseTranscriptBody(MANUAL_SRV3);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.format).toBe('srv3');
    expect(result.cues).toHaveLength(4);
    expect(result.segments.length).toBeGreaterThan(0);
  });

  it('auto-detects json3', () => {
    const result = parseTranscriptBody(ASR_JSON3_ROLLING);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.format).toBe('json3');
    expect(result.cues[0]).toEqual({ startMs: 0, endMs: 1000, text: 'hello' });
  });

  it.each(['', '   \n  ', EMPTY_SRV3])('reports empty-track for an unusable body', (body) => {
    expect(parseTranscriptBody(body)).toEqual({ ok: false, reason: 'empty-track' });
  });

  it.each(['not a caption body', '{"events":', '{"foo":1}', '{"events":"nope"}'])(
    'reports parse-failed for malformed input',
    (body) => {
      expect(parseTranscriptBody(body)).toEqual({ ok: false, reason: 'parse-failed' });
    },
  );

  it('reports parse-failed when the declared format does not match the body', () => {
    expect(parseTranscriptBody(MANUAL_SRV3, 'json3')).toEqual({
      ok: false,
      reason: 'parse-failed',
    });
    expect(parseTranscriptBody(ASR_JSON3_ROLLING, 'srv3')).toEqual({
      ok: false,
      reason: 'parse-failed',
    });
  });
});

describe('mergeCuesIntoSegments', () => {
  it('cuts at sentence punctuation once the segment reaches the minimum duration', () => {
    const segments = mergeCuesIntoSegments([
      cue(0, 2500, 'This is the first thought.'),
      cue(2500, 5000, 'And this is the second thought.'),
      cue(5000, 7500, 'Then a third one appears.'),
    ]);

    expect(segments).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 2500, text: 'This is the first thought.' },
      {
        id: 'seg_2500',
        startMs: 2500,
        endMs: 5000,
        text: 'And this is the second thought.',
      },
      { id: 'seg_5000', startMs: 5000, endMs: 7500, text: 'Then a third one appears.' },
    ]);
  });

  it('keeps punctuation-short fragments in the buffer until the minimum duration', () => {
    expect(
      mergeCuesIntoSegments([cue(0, 800, 'Hi.'), cue(800, 3000, 'How are you today?')]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 3000, text: 'Hi. How are you today?' },
    ]);
  });

  it('cuts on gaps longer than 700ms, not on a 700ms gap', () => {
    expect(
      mergeCuesIntoSegments([cue(0, 3000, 'First part'), cue(3800, 7000, 'Second part')]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 3000, text: 'First part' },
      { id: 'seg_3800', startMs: 3800, endMs: 7000, text: 'Second part' },
    ]);

    expect(
      mergeCuesIntoSegments([cue(0, 3000, 'First part'), cue(3700, 7000, 'Second part')]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 7000, text: 'First part Second part' },
    ]);
  });

  it('flushes before the 90-character buffer overflows', () => {
    const first = 'This sentence is already quite long but does not end with punctuation yet';
    const second = 'and this next piece pushes the buffer over the hard limit';
    expect(first.length).toBeLessThan(90);

    expect(
      mergeCuesIntoSegments([cue(0, 4000, first), cue(4000, 8000, second)]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 4000, text: first },
      { id: 'seg_4000', startMs: 4000, endMs: 8000, text: second },
    ]);
  });

  it('uses a comma as a soft boundary only past 60 chars or 8s', () => {
    const longComma =
      'This clause is deliberately long enough to cross the soft comma boundary,';
    expect(longComma.length).toBeGreaterThan(60);

    expect(
      mergeCuesIntoSegments([cue(0, 4000, longComma), cue(4000, 8000, 'then the next clause starts.')]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 4000, text: longComma },
      {
        id: 'seg_4000',
        startMs: 4000,
        endMs: 8000,
        text: 'then the next clause starts.',
      },
    ]);

    expect(
      mergeCuesIntoSegments([cue(0, 3000, 'First,'), cue(3000, 6000, 'second part')]),
    ).toEqual([{ id: 'seg_0', startMs: 0, endMs: 6000, text: 'First, second part' }]);

    expect(
      mergeCuesIntoSegments([cue(0, 8500, 'Even short,'), cue(8500, 11_000, 'next part')]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 8500, text: 'Even short,' },
      { id: 'seg_8500', startMs: 8500, endMs: 11_000, text: 'next part' },
    ]);
  });

  it('splits multi-cue segments at the 12s cap and starts the next segment there', () => {
    const segments = mergeCuesIntoSegments([
      cue(0, 3000, 'one'),
      cue(3000, 6000, 'two'),
      cue(6000, 9000, 'three'),
      cue(9000, 12_000, 'four'),
      cue(12_000, 15_000, 'five'),
    ]);

    expect(segments).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 12_000, text: 'one two three four' },
      { id: 'seg_12000', startMs: 12_000, endMs: 15_000, text: 'five' },
    ]);
    for (const segment of segments) {
      expect(segment.endMs - segment.startMs).toBeLessThanOrEqual(12_000);
    }
  });

  it('splits before a cue that would push a segment past 12s even from a short start', () => {
    const segments = mergeCuesIntoSegments([
      cue(0, 2000, 'Short intro'),
      cue(2000, 14_000, 'A long final stretch that would otherwise overrun the cap'),
    ]);

    expect(segments).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 2000, text: 'Short intro' },
      {
        id: 'seg_2000',
        startMs: 2000,
        endMs: 14_000,
        text: 'A long final stretch that would otherwise overrun the cap',
      },
    ]);
    for (const segment of segments) {
      expect(segment.endMs - segment.startMs).toBeLessThanOrEqual(12_000);
    }
  });

  it('keeps a single cue longer than 12s whole instead of cutting mid-word', () => {
    // Documented exception: the 12s cap splits between cues, never inside one.
    const segments = mergeCuesIntoSegments([
      cue(0, 14_000, 'A single unbroken cue runs the whole time'),
    ]);

    expect(segments).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 14_000, text: 'A single unbroken cue runs the whole time' },
    ]);
  });

  it('leaves a cue shorter than 2.5s short when a real gap bounds it', () => {
    // Documented exception: closing on a gap can yield a segment below the
    // 2.5s minimum; padding would overlap the next segment or add silence.
    expect(
      mergeCuesIntoSegments([cue(0, 2000, 'Short.'), cue(3000, 6000, 'Next part')]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 2000, text: 'Short.' },
      { id: 'seg_3000', startMs: 3000, endMs: 6000, text: 'Next part' },
    ]);
  });

  it('closes a gap-split segment that already ends a sentence', () => {
    expect(
      mergeCuesIntoSegments([
        cue(0, 3000, 'First thought without a stop'),
        cue(4000, 7000, 'Ready.'),
        cue(7000, 9000, 'Next part'),
      ]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 3000, text: 'First thought without a stop' },
      { id: 'seg_4000', startMs: 4000, endMs: 7000, text: 'Ready.' },
      { id: 'seg_7000', startMs: 7000, endMs: 9000, text: 'Next part' },
    ]);
  });

  it('closes a buffer-split segment that already ends a sentence', () => {
    const first = 'This first cue is long enough to nearly fill the hard buffer but not end a sentence';
    expect(`${first} All done.`.length).toBeGreaterThan(90);

    expect(
      mergeCuesIntoSegments([
        cue(0, 4000, first),
        cue(4000, 7000, 'All done.'),
        cue(7000, 9000, 'Next part'),
      ]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 4000, text: first },
      { id: 'seg_4000', startMs: 4000, endMs: 7000, text: 'All done.' },
      { id: 'seg_7000', startMs: 7000, endMs: 9000, text: 'Next part' },
    ]);
  });

  it('closes a 12s-split segment that already ends a sentence', () => {
    expect(
      mergeCuesIntoSegments([
        cue(0, 6000, 'First part without punctuation'),
        cue(6000, 13_000, 'Second part.'),
        cue(13_000, 15_000, 'Next part'),
      ]),
    ).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 6000, text: 'First part without punctuation' },
      { id: 'seg_6000', startMs: 6000, endMs: 13_000, text: 'Second part.' },
      { id: 'seg_13000', startMs: 13_000, endMs: 15_000, text: 'Next part' },
    ]);
  });

  it('merges a fragment shorter than 1.5s into its neighbor', () => {
    const segments = mergeCuesIntoSegments([
      cue(0, 2500, 'First sentence.'),
      cue(2500, 3500, 'Bye.'),
    ]);

    expect(segments).toEqual([
      { id: 'seg_0', startMs: 0, endMs: 3500, text: 'First sentence. Bye.' },
    ]);
  });

  it('merges ASR srv3 cues into 4-8s target segments', () => {
    const parsed = parseSrv3(ASR_SRV3);
    const segments = mergeCuesIntoSegments(parsed);

    expect(segments).toEqual([
      {
        id: 'seg_0',
        startMs: 0,
        endMs: 4400,
        text: 'so today i want to talk about something important that changed how i work',
      },
      {
        id: 'seg_4400',
        startMs: 4400,
        endMs: 9600,
        text: 'and why it matters so let me explain the whole idea',
      },
    ]);

    for (const segment of segments) {
      const duration = segment.endMs - segment.startMs;
      expect(duration).toBeGreaterThanOrEqual(2500);
      expect(duration).toBeLessThanOrEqual(8000);
    }
  });

  it('produces stable seg_<startMs> ids across re-parses', () => {
    const first = parseTranscriptBody(MANUAL_SRV3);
    const second = parseTranscriptBody(MANUAL_SRV3);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;

    expect(first.segments.map((segment) => segment.id)).toEqual(
      second.segments.map((segment) => segment.id),
    );
    expect(first.segments[0]?.id).toBe('seg_0');
    for (const segment of first.segments) {
      expect(segment.id).toBe(`seg_${segment.startMs}`);
    }
  });
});
