import { describe, expect, it } from 'vitest';

import {
  DICTATION_RATES,
  MAX_DICTATION_SESSIONS,
  createDictationSession,
  dictationCurrentIndex,
  dictationEntry,
  dictationRowLabel,
  dictationSkippedIds,
  isDictationRate,
  moveDictation,
  selectDictationSegment,
  setDictationRate,
  skipDictationSegment,
  writeDictationSession,
  type DictationSession,
} from '@/lib/dictation';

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
