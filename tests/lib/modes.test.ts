import { describe, expect, it } from 'vitest';

import {
  PRACTICE_MODES,
  PRACTICE_MODE_CAPABILITIES,
  isPracticeMode,
  playingSegmentId,
} from '@/lib/modes';

const SEGMENTS = [
  { id: 'seg_0', startMs: 0, endMs: 1_000 },
  { id: 'seg_1', startMs: 1_200, endMs: 2_000 },
  { id: 'seg_2', startMs: 2_000, endMs: 3_000 },
];

describe('practice modes', () => {
  it('lists watch, practice and dictation in picker order', () => {
    expect(PRACTICE_MODES).toEqual(['watch', 'practice', 'dictation']);
  });

  it('accepts only the implemented modes', () => {
    expect(isPracticeMode('practice')).toBe(true);
    expect(isPracticeMode('watch')).toBe(true);
    expect(isPracticeMode('dictation')).toBe(true);
    expect(isPracticeMode('shadow')).toBe(false);
    expect(isPracticeMode(null)).toBe(false);
  });

  it('marks only practice as a drill mode', () => {
    expect(PRACTICE_MODE_CAPABILITIES.practice).toMatchObject({
      label: 'Luyện',
      badge: 'Luyện nói',
      drill: true,
      continuousPlayback: false,
      dictation: false,
    });
    expect(PRACTICE_MODE_CAPABILITIES.watch).toMatchObject({
      label: 'Xem',
      badge: 'Đang xem',
      drill: false,
      continuousPlayback: true,
      dictation: false,
    });
  });

  it('exposes dictation as neither drill nor continuous playback', () => {
    expect(PRACTICE_MODE_CAPABILITIES.dictation).toEqual({
      label: 'Nghe chép',
      badge: 'Nghe chép',
      hint: 'Nghe một câu rồi gõ lại',
      drill: false,
      continuousPlayback: false,
      dictation: true,
    });
  });
});

describe('playingSegmentId', () => {
  it('returns the segment under the clock', () => {
    expect(playingSegmentId(SEGMENTS, 0)).toBe('seg_0');
    expect(playingSegmentId(SEGMENTS, 500)).toBe('seg_0');
    expect(playingSegmentId(SEGMENTS, 1_500)).toBe('seg_1');
  });

  it('switches at the exact start and keeps the previous through a gap', () => {
    expect(playingSegmentId(SEGMENTS, 1_000)).toBe('seg_0');
    expect(playingSegmentId(SEGMENTS, 1_100)).toBe('seg_0');
    expect(playingSegmentId(SEGMENTS, 2_000)).toBe('seg_2');
  });

  it('returns null before the first segment or without a transcript', () => {
    expect(playingSegmentId(SEGMENTS, -1)).toBeNull();
    expect(playingSegmentId(SEGMENTS, Number.NaN)).toBeNull();
    expect(playingSegmentId([], 500)).toBeNull();
    expect(playingSegmentId(null, 500)).toBeNull();
    expect(
      playingSegmentId(
        [{ id: 'seg_1', startMs: 2_000, endMs: 3_000 }],
        1_000,
      ),
    ).toBeNull();
  });

  it('keeps the last segment after its end and the video clock stops', () => {
    expect(playingSegmentId(SEGMENTS, 9_000)).toBe('seg_2');
  });
});
