import { describe, expect, it } from 'vitest';

import {
  DICTATION_RATES,
  MAX_DICTATION_SESSIONS,
  checkDictation,
  checkDictationSegment,
  createDictationSession,
  dictationCheckedIds,
  dictationCurrentIndex,
  dictationDraft,
  dictationEntry,
  dictationRevealedIds,
  dictationRowLabel,
  dictationSkippedIds,
  dictationSummary,
  dictationWordCount,
  idsByStatus,
  isDictationComplete,
  isDictationRate,
  moveDictation,
  normalizeDictationText,
  retryDictationSegment,
  revealDictationSegment,
  selectDictationSegment,
  setDictationDraft,
  setDictationIgnoreEdgeExtras,
  setDictationRate,
  skipDictationSegment,
  tokenizeDictation,
  writeDictationSession,
  type DictationResult,
  type DictationSession,
} from '@/lib/dictation';

function kinds(result: DictationResult): string[] {
  return result.words.map((word) => word.kind);
}

const SEGMENTS = [
  { id: 'seg_0', startMs: 0, endMs: 1_000, text: 'Hello there.' },
  { id: 'seg_1', startMs: 1_200, endMs: 2_000, text: 'General Kenobi!' },
  { id: 'seg_2', startMs: 2_000, endMs: 3_000, text: 'You are a bold one.' },
];

describe('dictation session', () => {
  it('starts at the active segment, else the first, else empty', () => {
    expect(createDictationSession(SEGMENTS, 'seg_1').currentSegmentId).toBe(
      'seg_1',
    );
    expect(createDictationSession(SEGMENTS, 'missing').currentSegmentId).toBe(
      'seg_0',
    );
    expect(createDictationSession(SEGMENTS, null).currentSegmentId).toBe(
      'seg_0',
    );

    const empty = createDictationSession([], 'seg_1');
    expect(empty.currentSegmentId).toBeNull();
    expect(empty.rate).toBe(1);
    expect(empty.entries).toEqual({});
  });

  it('resolves the current index and falls back to the first when stale', () => {
    const session = createDictationSession(SEGMENTS, 'seg_2');
    expect(dictationCurrentIndex(session, SEGMENTS)).toBe(2);
    expect(
      dictationCurrentIndex(
        { ...session, currentSegmentId: 'gone' },
        SEGMENTS,
      ),
    ).toBe(0);
    expect(dictationCurrentIndex(session, [])).toBe(-1);
    expect(dictationCurrentIndex(null, SEGMENTS)).toBe(-1);
  });

  it('selects only an existing segment and keeps the same object otherwise', () => {
    const session = createDictationSession(SEGMENTS, 'seg_0');
    expect(
      selectDictationSegment(session, 'seg_2', SEGMENTS).currentSegmentId,
    ).toBe('seg_2');
    expect(selectDictationSegment(session, 'missing', SEGMENTS)).toBe(session);
    expect(selectDictationSegment(session, 'seg_0', SEGMENTS)).toBe(session);
  });

  it('moves next/previous without wrapping or replaying the boundaries', () => {
    const start = createDictationSession(SEGMENTS, 'seg_0');
    const middle = moveDictation(start, SEGMENTS, 1);
    expect(middle.currentSegmentId).toBe('seg_1');
    expect(moveDictation(middle, SEGMENTS, -1)).toEqual(start);

    expect(moveDictation(start, SEGMENTS, -1)).toBe(start);
    const last = createDictationSession(SEGMENTS, 'seg_2');
    expect(moveDictation(last, SEGMENTS, 1)).toBe(last);
  });

  it('skip marks the sentence skipped without marking it done, then advances', () => {
    const start = createDictationSession(SEGMENTS, 'seg_0');
    const skipped = skipDictationSegment(start, SEGMENTS);

    expect(skipped.currentSegmentId).toBe('seg_1');
    expect(dictationEntry(skipped, 'seg_0')).toEqual({ status: 'skipped' });
    expect(dictationSkippedIds(skipped)).toEqual(new Set(['seg_0']));
    // A skipped row is only skipped; no done/checked state exists for it.
    expect(skipped.entries.seg_0).toEqual({ status: 'skipped' });

    const advanced = moveDictation(skipped, SEGMENTS, 1);
    expect(advanced.currentSegmentId).toBe('seg_2');
    expect(dictationEntry(advanced, 'seg_0')).toEqual({ status: 'skipped' });
  });

  it('keeps the entry when skipping the last sentence without moving', () => {
    const last = createDictationSession(SEGMENTS, 'seg_2');
    const skipped = skipDictationSegment(last, SEGMENTS);

    expect(skipped.currentSegmentId).toBe('seg_2');
    expect(dictationEntry(skipped, 'seg_2')).toEqual({ status: 'skipped' });
    expect(skipped.rate).toBe(last.rate);
  });

  it('clamps the local play rate to 0.75x/1x only', () => {
    expect(DICTATION_RATES).toEqual([0.75, 1]);
    expect(isDictationRate(0.75)).toBe(true);
    expect(isDictationRate(1)).toBe(true);
    expect(isDictationRate(0.5)).toBe(false);
    expect(isDictationRate('1')).toBe(false);

    const session = createDictationSession(SEGMENTS, 'seg_1');
    const slower = setDictationRate(session, 0.75);
    expect(slower.rate).toBe(0.75);
    expect(slower.currentSegmentId).toBe('seg_1');
    expect(setDictationRate(session, 0.5)).toBe(session);
  });

  it('builds a concealed row label that never leaks the sentence text', () => {
    const segment = SEGMENTS[1]!;
    const label = dictationRowLabel(1, segment, false);

    expect(label).toContain('Câu 2');
    expect(label).toContain('0:01');
    expect(label).toContain('0:02');
    expect(label).not.toContain(segment.text);
    expect(label).not.toContain('Kenobi');

    expect(dictationRowLabel(1, segment, true)).toContain('đã bỏ qua');
  });
});

describe('dictation session memory', () => {
  it('keeps one session per video and evicts the least recently used', () => {
    let store = new Map<string, DictationSession>();
    for (let index = 0; index < MAX_DICTATION_SESSIONS; index += 1) {
      store = writeDictationSession(
        store,
        `video-${index}`,
        createDictationSession(SEGMENTS, 'seg_0'),
      );
    }
    expect(store.size).toBe(MAX_DICTATION_SESSIONS);

    // Touching an existing video moves it to the newest slot without evicting.
    const touched = store.get('video-0');
    expect(touched).toBeDefined();
    store = writeDictationSession(store, 'video-0', {
      ...touched!,
      rate: 0.75,
    });
    expect(store.size).toBe(MAX_DICTATION_SESSIONS);

    store = writeDictationSession(
      store,
      'video-new',
      createDictationSession(SEGMENTS, 'seg_1'),
    );
    expect(store.size).toBe(MAX_DICTATION_SESSIONS);
    expect(store.has('video-0')).toBe(true);
    expect(store.has('video-1')).toBe(false);
    expect(store.has('video-new')).toBe(true);
    expect(store.get('video-0')?.rate).toBe(0.75);
    expect(store.get('video-new')?.currentSegmentId).toBe('seg_1');
  });

  it('keeps sessions for different videos independent', () => {
    let store = new Map<string, DictationSession>();
    const first = skipDictationSegment(
      createDictationSession(SEGMENTS, 'seg_0'),
      SEGMENTS,
    );
    store = writeDictationSession(store, 'video-a', first);
    store = writeDictationSession(
      store,
      'video-b',
      createDictationSession(SEGMENTS, 'seg_2'),
    );

    expect(store.get('video-a')?.currentSegmentId).toBe('seg_1');
    expect(store.get('video-a')?.entries.seg_0).toEqual({
      status: 'skipped',
    });
    expect(store.get('video-b')?.currentSegmentId).toBe('seg_2');
    expect(dictationEntry(store.get('video-b')!, 'seg_0')).toBeNull();
  });
});

describe('dictation normalization', () => {
  it.each([
    ['  Hello,   WORLD! ', 'hello world'],
    ["Don't stop — I can't, won't.", 'dont stop i cant wont'],
    ['well-known self-esteem', 'well known self esteem'],
    ['Hello,world', 'hello world'],
    ['It’s John’s book.', 'its johns book'],
    ['Ｈｅｌｌｏ　ｗｏｒｌｄ', 'hello world'],
    ['cat—dog–bird', 'cat dog bird'],
    ['...!?—', ''],
    ['Café déjà vu', 'café déjà vu'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeDictationText(input)).toBe(expected);
  });

  it('tokenizes words while keeping the original display forms', () => {
    const tokens = tokenizeDictation("Hello, world! It's well-known.");

    expect(tokens.map((token) => token.normalized)).toEqual([
      'hello',
      'world',
      'its',
      'well',
      'known',
    ]);
    expect(tokens.map((token) => token.display)).toEqual([
      'Hello,',
      'world!',
      "It's",
      'well',
      'known.',
    ]);
  });

  it('carries exact separators and reconstructs each source sentence', () => {
    const sentences = [
      'well-known',
      'Hello,world',
      'Hello,   world!',
      "It’s John’s book.",
      '"Quoted," she said.',
      'state-of-the-art',
      "rock 'n' roll",
    ];

    for (const sentence of sentences) {
      const rendered = tokenizeDictation(sentence)
        .map((token) => `${token.separator}${token.display}`)
        .join('');
      expect(rendered).toBe(sentence);
    }
  });

  it('counts words for the pre-check hint', () => {
    expect(dictationWordCount("I can't go.")).toBe(3);
    expect(dictationWordCount('state-of-the-art')).toBe(4);
    expect(dictationWordCount('...')).toBe(0);
  });
});

describe('dictation checking', () => {
  it('marks a fully correct sentence and ignores case/punctuation', () => {
    const result = checkDictation('Hello, world!', 'HELLO WORLD');

    expect(result).not.toBeNull();
    expect(result!.correct).toBe(2);
    expect(result!.total).toBe(2);
    expect(kinds(result!)).toEqual(['correct', 'correct']);
    expect(result!.words[0]!.display).toBe('Hello,');
    expect(result!.extras).toEqual([]);
  });

  it('marks a missing original word without inventing an extra', () => {
    const result = checkDictation('hello brave new world', 'hello new world')!;

    expect(kinds(result)).toEqual(['correct', 'missing', 'correct', 'correct']);
    expect(result.correct).toBe(3);
    expect(result.missing).toBe(1);
    expect(result.wrong).toBe(0);
    expect(result.near).toBe(0);
    expect(result.extras).toEqual([]);
  });

  it('pairs a wrong word as a substitution, not missing + extra', () => {
    const result = checkDictation('alpha beta gamma', 'alpha delta gamma')!;

    expect(kinds(result)).toEqual(['correct', 'wrong', 'correct']);
    expect(result.wrong).toBe(1);
    expect(result.missing).toBe(0);
    expect(result.extras).toEqual([]);
  });

  it('lists typed words with no original counterpart as extras', () => {
    const result = checkDictation('hello world', 'hello BIG world')!;

    expect(result.correct).toBe(2);
    expect(result.total).toBe(2);
    expect(kinds(result)).toEqual(['correct', 'correct']);
    expect(result.extras).toEqual(['BIG']);
  });

  it('marks a one-edit typo of a 4+ letter word as near, not correct', () => {
    const result = checkDictation('hello world', 'hello word')!;

    expect(result.near).toBe(1);
    expect(result.correct).toBe(1);
    expect(result.wrong).toBe(0);
    expect(result.missing).toBe(0);
    expect(kinds(result)).toEqual(['correct', 'near']);
    expect(result.words[1]!.display).toBe('world');

    const exactlyFour = checkDictation('word', 'ward')!;
    expect(exactlyFour.near).toBe(1);
  });

  it('treats a short typo and a two-edit typo as wrong', () => {
    const short = checkDictation('cat', 'cut')!;
    expect(short.near).toBe(0);
    expect(short.wrong).toBe(1);
    expect(kinds(short)).toEqual(['wrong']);

    const twoEdits = checkDictation('book', 'back')!;
    expect(twoEdits.near).toBe(0);
    expect(twoEdits.wrong).toBe(1);
    expect(kinds(twoEdits)).toEqual(['wrong']);
  });

  it('handles repeated words one-to-one', () => {
    const short = checkDictation('the the', 'the')!;
    expect(kinds(short)).toEqual(['correct', 'missing']);
    expect(short.missing).toBe(1);

    const long = checkDictation('the the', 'the the the')!;
    expect(kinds(long)).toEqual(['correct', 'correct']);
    expect(long.extras).toEqual(['the']);
    expect(long.correct).toBe(2);
  });

  it('treats contractions with or without apostrophes as the same word', () => {
    const result = checkDictation("I can't go", 'i cant go')!;
    expect(kinds(result)).toEqual(['correct', 'correct', 'correct']);
    expect(result.correct).toBe(3);

    const curly = checkDictation('It’s John’s', "it's johns")!;
    expect(curly.correct).toBe(2);
    expect(curly.total).toBe(2);
  });

  it('splits hyphenated words into aligned words', () => {
    const result = checkDictation(
      'well-known state-of-the-art',
      'well known state of the art',
    )!;

    expect(result.total).toBe(6);
    expect(result.correct).toBe(6);
    expect(result.missing).toBe(0);
    expect(result.extras).toEqual([]);
  });

  it('returns null for empty, whitespace or punctuation-only input', () => {
    expect(checkDictation('hello', '')).toBeNull();
    expect(checkDictation('hello', '   ')).toBeNull();
    expect(checkDictation('hello', '...!?—')).toBeNull();
  });

  it('does not glue words split by punctuation without spacing', () => {
    const result = checkDictation('Hello,world', 'hello world')!;

    expect(result.total).toBe(2);
    expect(result.correct).toBe(2);
  });

  it('reconstructs the original sentence exactly in the inline diff', () => {
    const render = (original: string, typed: string): string =>
      checkDictation(original, typed)!.words
        .map((word) => `${word.separator}${word.display}`)
        .join('');

    expect(render('well-known', 'well known')).toBe('well-known');
    expect(render('Hello,world', 'hello world')).toBe('Hello,world');
    expect(render('Hello,   world!', 'hello world')).toBe('Hello,   world!');
    expect(render('It’s John’s book.', 'its johns book')).toBe(
      'It’s John’s book.',
    );
    expect(render('"Quoted," she said.', 'quoted she said')).toBe(
      '"Quoted," she said.',
    );
    // Missing/wrong words keep their surrounding separators too.
    expect(render('well-known', 'well')).toBe('well-known');
    expect(render('Hello,world', 'goodbye world')).toBe('Hello,world');
  });
});

describe('dictation edge extras', () => {
  type EdgeCase = {
    name: string;
    original: string;
    typed: string;
    expectedKinds: string[];
    extras: string[];
    ignoredExtras: string[];
    counts: {
      correct: number;
      near: number;
      missing: number;
      wrong: number;
    };
  };

  const CASES: EdgeCase[] = [
    {
      name: 'ignores an extra word before the first match',
      original: 'hello world',
      typed: 'oh hello world',
      expectedKinds: ['correct', 'correct'],
      extras: [],
      ignoredExtras: ['oh'],
      counts: { correct: 2, near: 0, missing: 0, wrong: 0 },
    },
    {
      name: 'ignores an extra word after the last match',
      original: 'hello world',
      typed: 'hello world extra',
      expectedKinds: ['correct', 'correct'],
      extras: [],
      ignoredExtras: ['extra'],
      counts: { correct: 2, near: 0, missing: 0, wrong: 0 },
    },
    {
      name: 'ignores extras on both edges at once',
      original: 'hello world',
      typed: 'oh hello world extra',
      expectedKinds: ['correct', 'correct'],
      extras: [],
      ignoredExtras: ['oh', 'extra'],
      counts: { correct: 2, near: 0, missing: 0, wrong: 0 },
    },
    {
      name: 'keeps middle extras as extras beside ignored edge extras',
      original: 'hello brave world',
      typed: 'oh hello big brave world extra',
      expectedKinds: ['correct', 'correct', 'correct'],
      extras: ['big'],
      ignoredExtras: ['oh', 'extra'],
      counts: { correct: 3, near: 0, missing: 0, wrong: 0 },
    },
    {
      name: 'pairs a boundary near-miss after a leading extra',
      original: 'hello world',
      typed: 'oh hello wrld',
      expectedKinds: ['correct', 'near'],
      extras: [],
      ignoredExtras: ['oh'],
      counts: { correct: 1, near: 1, missing: 0, wrong: 0 },
    },
    {
      name: 'pairs a boundary near-miss before a trailing extra',
      original: 'hello world',
      typed: 'hello wrld extra',
      expectedKinds: ['correct', 'near'],
      extras: [],
      ignoredExtras: ['extra'],
      counts: { correct: 1, near: 1, missing: 0, wrong: 0 },
    },
    {
      name: 'without an exact match pairs substitutions, then ignores the rest',
      original: 'alpha beta',
      typed: 'gamma delta epsilon',
      expectedKinds: ['wrong', 'wrong'],
      extras: [],
      ignoredExtras: ['epsilon'],
      counts: { correct: 0, near: 0, missing: 0, wrong: 2 },
    },
    {
      name: 'keeps readable display forms on ignored extras',
      original: 'hello world',
      typed: 'Oh, hello world',
      expectedKinds: ['correct', 'correct'],
      extras: [],
      ignoredExtras: ['Oh,'],
      counts: { correct: 2, near: 0, missing: 0, wrong: 0 },
    },
  ];

  it.each(CASES)('$name', (testCase) => {
    const result = checkDictation(testCase.original, testCase.typed, {
      ignoreEdgeExtras: true,
    })!;

    expect(kinds(result)).toEqual(testCase.expectedKinds);
    expect(result.extras).toEqual(testCase.extras);
    expect(result.ignoredExtras).toEqual(testCase.ignoredExtras);
    expect(result.correct).toBe(testCase.counts.correct);
    expect(result.near).toBe(testCase.counts.near);
    expect(result.missing).toBe(testCase.counts.missing);
    expect(result.wrong).toBe(testCase.counts.wrong);
    expect(result.total).toBe(testCase.expectedKinds.length);
  });

  it('is strict by default and when the option is explicitly off', () => {
    const strictDefault = checkDictation(
      'hello world',
      'oh hello world',
    )!;
    expect(strictDefault.extras).toEqual(['oh']);
    expect(strictDefault.ignoredExtras).toEqual([]);

    const strictOff = checkDictation('hello world', 'oh hello world extra', {
      ignoreEdgeExtras: false,
    })!;
    expect(strictOff.extras).toEqual(['oh', 'extra']);
    expect(strictOff.ignoredExtras).toEqual([]);
  });

  it('always exposes ignoredExtras, even when empty', () => {
    expect(checkDictation('hello world', 'hello world')!.ignoredExtras).toEqual(
      [],
    );
    expect(checkDictation('hello world', 'hello BIG world')!.ignoredExtras).toEqual(
      [],
    );
  });

  it('never changes counts between the strict and tolerant diffs', () => {
    const original = 'hello brave world';
    const typed = 'oh hello big brave world extra';
    const strict = checkDictation(original, typed)!;
    const tolerant = checkDictation(original, typed, {
      ignoreEdgeExtras: true,
    })!;

    expect(strict.extras).toEqual(['oh', 'big', 'extra']);
    expect(tolerant.extras).toEqual(['big']);
    expect(tolerant.ignoredExtras).toEqual(['oh', 'extra']);
    expect(tolerant.correct).toBe(strict.correct);
    expect(tolerant.near).toBe(strict.near);
    expect(tolerant.missing).toBe(strict.missing);
    expect(tolerant.wrong).toBe(strict.wrong);
    expect(tolerant.total).toBe(strict.total);
  });
});

describe('dictation session edge tolerance', () => {
  it('defaults a fresh session to on and toggles through one pure setter', () => {
    const session = createDictationSession(SEGMENTS, 'seg_0');

    expect(session.ignoreEdgeExtras).toBe(true);
    expect(setDictationIgnoreEdgeExtras(session, true)).toBe(session);

    const off = setDictationIgnoreEdgeExtras(session, false);
    expect(off.ignoreEdgeExtras).toBe(false);
    expect(off.currentSegmentId).toBe('seg_0');
    expect(off.rate).toBe(session.rate);
    // Pure: the input session is never mutated.
    expect(session.ignoreEdgeExtras).toBe(true);
  });

  it('passes the session toggle to check and reveal', () => {
    const on = createDictationSession(SEGMENTS, 'seg_0');
    const off = setDictationIgnoreEdgeExtras(on, false);

    const checkedOn = checkDictationSegment(
      on,
      'seg_0',
      SEGMENTS[0]!.text,
      'oh hello there',
    );
    const checkedOff = checkDictationSegment(
      off,
      'seg_0',
      SEGMENTS[0]!.text,
      'oh hello there',
    );
    const onEntry = dictationEntry(checkedOn, 'seg_0');
    const offEntry = dictationEntry(checkedOff, 'seg_0');
    if (onEntry?.status !== 'checked' || offEntry?.status !== 'checked') {
      throw new Error('expected checked entries');
    }
    expect(onEntry.result.ignoredExtras).toEqual(['oh']);
    expect(onEntry.result.extras).toEqual([]);
    expect(offEntry.result.ignoredExtras).toEqual([]);
    expect(offEntry.result.extras).toEqual(['oh']);

    const revealedOn = revealDictationSegment(
      on,
      'seg_0',
      SEGMENTS[0]!.text,
      'oh hello there',
    );
    const revealedOff = revealDictationSegment(
      off,
      'seg_0',
      SEGMENTS[0]!.text,
      'oh hello there',
    );
    const revealedOnEntry = dictationEntry(revealedOn, 'seg_0');
    const revealedOffEntry = dictationEntry(revealedOff, 'seg_0');
    if (
      revealedOnEntry?.status !== 'revealed' ||
      revealedOffEntry?.status !== 'revealed'
    ) {
      throw new Error('expected revealed entries');
    }
    expect(revealedOnEntry.result?.ignoredExtras).toEqual(['oh']);
    expect(revealedOffEntry.result?.ignoredExtras).toEqual([]);
    expect(revealedOffEntry.result?.extras).toEqual(['oh']);
  });

  it('keeps the toggle across sentence switches and retry', () => {
    let session = setDictationIgnoreEdgeExtras(
      createDictationSession(SEGMENTS, 'seg_0'),
      false,
    );
    session = checkDictationSegment(
      session,
      'seg_0',
      SEGMENTS[0]!.text,
      'hello there',
    );

    const next = moveDictation(session, SEGMENTS, 1);
    expect(next.ignoreEdgeExtras).toBe(false);

    const back = selectDictationSegment(next, 'seg_0', SEGMENTS);
    expect(back.ignoreEdgeExtras).toBe(false);

    // Thử lại reopens the sentence but keeps the learner's session choice.
    const retried = retryDictationSegment(back, 'seg_0');
    expect(retried.ignoreEdgeExtras).toBe(false);
    expect(dictationEntry(retried, 'seg_0')).toBeNull();
  });

  it('gives a restarted (fresh) session the tolerance back on', () => {
    const off = setDictationIgnoreEdgeExtras(
      createDictationSession(SEGMENTS, 'seg_0'),
      false,
    );
    expect(off.ignoreEdgeExtras).toBe(false);
    expect(createDictationSession(SEGMENTS, null).ignoreEdgeExtras).toBe(true);
  });
});

describe('dictation drafts and checks in a session', () => {
  it('keeps one draft per sentence', () => {
    const start = createDictationSession(SEGMENTS, 'seg_0');
    const first = setDictationDraft(start, 'seg_0', 'hello there');

    expect(dictationDraft(first, 'seg_0')).toBe('hello there');
    expect(dictationDraft(first, 'seg_1')).toBe('');
    expect(setDictationDraft(first, 'seg_0', 'hello there')).toBe(first);

    const second = setDictationDraft(first, 'seg_1', 'general');
    expect(dictationDraft(second, 'seg_0')).toBe('hello there');
    expect(dictationDraft(second, 'seg_1')).toBe('general');
  });

  it('checks a sentence with its result and keeps the typed text', () => {
    const start = setDictationDraft(
      createDictationSession(SEGMENTS, 'seg_0'),
      'seg_0',
      'draft',
    );
    const checked = checkDictationSegment(
      start,
      'seg_0',
      SEGMENTS[0]!.text,
      'Hello there',
    );
    const entry = dictationEntry(checked, 'seg_0');

    expect(entry?.status).toBe('checked');
    if (entry?.status !== 'checked') {
      throw new Error('expected a checked entry');
    }
    expect(entry.typed).toBe('Hello there');
    expect(entry.result.correct).toBe(2);
    expect(entry.result.total).toBe(2);
    expect(dictationDraft(checked, 'seg_0')).toBe('Hello there');
    expect(dictationCheckedIds(checked)).toEqual(new Set(['seg_0']));
  });

  it('ignores empty or punctuation-only checks', () => {
    const start = createDictationSession(SEGMENTS, 'seg_0');

    expect(
      checkDictationSegment(start, 'seg_0', SEGMENTS[0]!.text, ''),
    ).toBe(start);
    expect(
      checkDictationSegment(start, 'seg_0', SEGMENTS[0]!.text, '...'),
    ).toBe(start);
    expect(dictationEntry(start, 'seg_0')).toBeNull();
  });

  it('retries by clearing only the current draft and entry', () => {
    let session = createDictationSession(SEGMENTS, 'seg_0');
    session = setDictationDraft(session, 'seg_0', 'draft zero');
    session = checkDictationSegment(
      session,
      'seg_0',
      SEGMENTS[0]!.text,
      'hello there',
    );
    session = setDictationDraft(session, 'seg_1', 'draft one');

    const retried = retryDictationSegment(session, 'seg_0');
    expect(dictationEntry(retried, 'seg_0')).toBeNull();
    expect(dictationDraft(retried, 'seg_0')).toBe('');
    expect(dictationDraft(retried, 'seg_1')).toBe('draft one');
  });

  it('keeps a checked entry when the learner skips the sentence', () => {
    const checked = checkDictationSegment(
      createDictationSession(SEGMENTS, 'seg_0'),
      'seg_0',
      SEGMENTS[0]!.text,
      'hello there',
    );
    const skipped = skipDictationSegment(checked, SEGMENTS);

    expect(skipped.currentSegmentId).toBe('seg_1');
    expect(dictationEntry(skipped, 'seg_0')?.status).toBe('checked');
    expect(dictationCheckedIds(skipped)).toEqual(new Set(['seg_0']));
    expect(dictationSkippedIds(skipped)).toEqual(new Set());
  });

  it('preserves checked entries and drafts across navigation', () => {
    let session = createDictationSession(SEGMENTS, 'seg_0');
    session = setDictationDraft(session, 'seg_0', 'hello there');
    session = checkDictationSegment(
      session,
      'seg_0',
      SEGMENTS[0]!.text,
      'hello there',
    );

    const next = moveDictation(session, SEGMENTS, 1);
    expect(dictationEntry(next, 'seg_0')?.status).toBe('checked');
    expect(dictationDraft(next, 'seg_0')).toBe('hello there');

    const back = selectDictationSegment(next, 'seg_0', SEGMENTS);
    expect(dictationEntry(back, 'seg_0')?.status).toBe('checked');
  });

  it('labels a checked concealed row without leaking its text', () => {
    const label = dictationRowLabel(0, SEGMENTS[0]!, false, true);

    expect(label).toContain('đã kiểm tra');
    expect(label).not.toContain(SEGMENTS[0]!.text);
    expect(label).not.toContain('Hello');
  });
});

describe('dictation id sets', () => {
  it('indexes entry ids by status through one shared helper', () => {
    let session = createDictationSession(SEGMENTS, 'seg_0');
    session = checkDictationSegment(
      session,
      'seg_0',
      SEGMENTS[0]!.text,
      'Hello there',
    );
    session = revealDictationSegment(
      session,
      'seg_1',
      SEGMENTS[1]!.text,
      '',
    );
    session = selectDictationSegment(session, 'seg_2', SEGMENTS);
    session = skipDictationSegment(session, SEGMENTS);

    expect(idsByStatus(session, 'checked')).toEqual(new Set(['seg_0']));
    expect(idsByStatus(session, 'revealed')).toEqual(new Set(['seg_1']));
    expect(idsByStatus(session, 'skipped')).toEqual(new Set(['seg_2']));
    expect(dictationCheckedIds(session)).toEqual(
      idsByStatus(session, 'checked'),
    );
    expect(dictationRevealedIds(session)).toEqual(
      idsByStatus(session, 'revealed'),
    );
    expect(dictationSkippedIds(session)).toEqual(
      idsByStatus(session, 'skipped'),
    );
    expect(idsByStatus(session, 'checked')).not.toEqual(
      idsByStatus(session, 'skipped'),
    );
  });
});

describe('dictation reveal', () => {
  it('reveals with a diff when the draft has words', () => {
    const start = setDictationDraft(
      createDictationSession(SEGMENTS, 'seg_0'),
      'seg_0',
      'Hello theme',
    );
    const revealed = revealDictationSegment(
      start,
      'seg_0',
      SEGMENTS[0]!.text,
      'Hello theme',
    );
    const entry = dictationEntry(revealed, 'seg_0');

    expect(entry?.status).toBe('revealed');
    if (entry?.status !== 'revealed') {
      throw new Error('expected a revealed entry');
    }
    expect(entry.typed).toBe('Hello theme');
    expect(entry.result?.correct).toBe(1);
    expect(entry.result?.near).toBe(1);
    expect(dictationRevealedIds(revealed)).toEqual(new Set(['seg_0']));
    expect(dictationCheckedIds(revealed)).toEqual(new Set());
    expect(dictationDraft(revealed, 'seg_0')).toBe('Hello theme');
  });

  it('reveals an empty draft without inventing a result', () => {
    const revealed = revealDictationSegment(
      createDictationSession(SEGMENTS, 'seg_0'),
      'seg_0',
      SEGMENTS[0]!.text,
      '',
    );

    expect(dictationEntry(revealed, 'seg_0')).toEqual({
      status: 'revealed',
      typed: '',
      result: null,
    });
    expect(dictationRevealedIds(revealed)).toEqual(new Set(['seg_0']));
  });

  it('never overwrites a checked or revealed entry', () => {
    const checked = checkDictationSegment(
      createDictationSession(SEGMENTS, 'seg_0'),
      'seg_0',
      SEGMENTS[0]!.text,
      'Hello there',
    );
    expect(
      revealDictationSegment(checked, 'seg_0', SEGMENTS[0]!.text, 'other'),
    ).toBe(checked);

    const revealed = revealDictationSegment(
      createDictationSession(SEGMENTS, 'seg_0'),
      'seg_0',
      SEGMENTS[0]!.text,
      '',
    );
    expect(
      checkDictationSegment(revealed, 'seg_0', SEGMENTS[0]!.text, 'Hello there'),
    ).toBe(revealed);
    expect(
      revealDictationSegment(revealed, 'seg_0', SEGMENTS[0]!.text, 'now'),
    ).toBe(revealed);
  });

  it('keeps revealed entries out of skipped ids and skipped status', () => {
    const revealed = revealDictationSegment(
      createDictationSession(SEGMENTS, 'seg_0'),
      'seg_0',
      SEGMENTS[0]!.text,
      '',
    );
    const skipped = skipDictationSegment(revealed, SEGMENTS);

    expect(skipped.currentSegmentId).toBe('seg_1');
    expect(dictationEntry(skipped, 'seg_0')?.status).toBe('revealed');
    expect(dictationSkippedIds(skipped)).toEqual(new Set());
  });

  it('retries a revealed sentence by clearing its entry and draft', () => {
    let session = createDictationSession(SEGMENTS, 'seg_0');
    session = setDictationDraft(session, 'seg_0', 'hello there');
    session = revealDictationSegment(
      session,
      'seg_0',
      SEGMENTS[0]!.text,
      'hello there',
    );
    session = setDictationDraft(session, 'seg_1', 'draft one');

    const retried = retryDictationSegment(session, 'seg_0');
    expect(dictationEntry(retried, 'seg_0')).toBeNull();
    expect(dictationDraft(retried, 'seg_0')).toBe('');
    expect(dictationDraft(retried, 'seg_1')).toBe('draft one');
    expect(dictationRevealedIds(retried)).toEqual(new Set());
  });

  it('labels a revealed concealed row without leaking its text', () => {
    const label = dictationRowLabel(1, SEGMENTS[1]!, false, false, true);

    expect(label).toContain('đã xem đáp án');
    expect(label).toContain('Câu 2');
    expect(label).not.toContain(SEGMENTS[1]!.text);
    expect(label).not.toContain('Kenobi');
  });
});

describe('dictation summary', () => {
  const FOUR = [
    ...SEGMENTS,
    { id: 'seg_3', startMs: 3_200, endMs: 4_000, text: 'This is the way.' },
  ];

  it('counts checked, revealed and skipped sentences separately', () => {
    let session = createDictationSession(FOUR, 'seg_0');
    session = setDictationDraft(session, 'seg_0', 'Hello there');
    session = checkDictationSegment(
      session,
      'seg_0',
      FOUR[0]!.text,
      'Hello there',
    );
    // The revealed result must never enter accuracy, even when it is exact.
    session = revealDictationSegment(
      session,
      'seg_1',
      FOUR[1]!.text,
      'General Kenobi!',
    );
    session = selectDictationSegment(session, 'seg_2', FOUR);
    session = skipDictationSegment(session, FOUR);

    expect(dictationSummary(session, FOUR)).toEqual({
      attempted: 2,
      total: 4,
      correct: 2,
      words: 2,
      near: 0,
      revealed: 1,
      skipped: 1,
    });
    expect(isDictationComplete(session, FOUR)).toBe(false);

    const done = checkDictationSegment(
      session,
      'seg_3',
      FOUR[3]!.text,
      'this is the way',
    );
    expect(isDictationComplete(done, FOUR)).toBe(true);
  });

  it('aggregates near-misses from checked entries only', () => {
    const list = [
      { id: 'a', startMs: 0, endMs: 1_000, text: 'hello world' },
      { id: 'b', startMs: 1_000, endMs: 2_000, text: 'hello world' },
    ];
    let session = createDictationSession(list, 'a');
    session = checkDictationSegment(session, 'a', list[0]!.text, 'hello word');
    session = revealDictationSegment(session, 'b', list[1]!.text, 'hello world');

    expect(dictationSummary(session, list)).toEqual({
      attempted: 2,
      total: 2,
      correct: 1,
      words: 2,
      near: 1,
      revealed: 1,
      skipped: 0,
    });
    expect(isDictationComplete(session, list)).toBe(true);
  });

  it('ignores stale entries and treats an empty list as incomplete', () => {
    const session: DictationSession = {
      ...createDictationSession(SEGMENTS, 'seg_0'),
      entries: {
        gone: {
          status: 'checked',
          typed: 'hello',
          result: checkDictation('hello', 'hello')!,
        },
      },
    };

    expect(dictationSummary(session, SEGMENTS)).toEqual({
      attempted: 0,
      total: 3,
      correct: 0,
      words: 0,
      near: 0,
      revealed: 0,
      skipped: 0,
    });
    expect(isDictationComplete(session, [])).toBe(false);
    expect(dictationSummary(session, [])).toEqual({
      attempted: 0,
      total: 0,
      correct: 0,
      words: 0,
      near: 0,
      revealed: 0,
      skipped: 0,
    });
  });
});
