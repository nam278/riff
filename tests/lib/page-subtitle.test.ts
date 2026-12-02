import { describe, expect, it } from 'vitest';

import {
  PAGE_SUBTITLE_PORT,
  isPageSubtitleState,
  makePageSubtitleState,
  type PageSubtitleInput,
  type PageSubtitleState,
} from '@/lib/page-subtitle';

const BASE: PageSubtitleInput = {
  enabled: true,
  isAd: false,
  videoId: 'dQw4w9WgXcQ',
  segment: { id: 'seg_1000', text: '  Hello there.  ' },
  translation: '  Xin chào.  ',
};

describe('makePageSubtitleState', () => {
  it('normalizes the active sentence and its Vietnamese translation', () => {
    expect(makePageSubtitleState(BASE)).toEqual({
      videoId: 'dQw4w9WgXcQ',
      segmentId: 'seg_1000',
      text: 'Hello there.',
      translation: 'Xin chào.',
    });
  });

  it('omits an empty translation', () => {
    expect(
      makePageSubtitleState({ ...BASE, translation: '   ' }),
    ).toMatchObject({ translation: null });
  });

  it('returns null when the feature is off', () => {
    expect(makePageSubtitleState({ ...BASE, enabled: false })).toBeNull();
  });

  it('returns null while an ad is showing', () => {
    expect(makePageSubtitleState({ ...BASE, isAd: true })).toBeNull();
  });

  it('returns null without a video or a sentence', () => {
    expect(makePageSubtitleState({ ...BASE, videoId: null })).toBeNull();
    expect(makePageSubtitleState({ ...BASE, segment: null })).toBeNull();
    expect(
      makePageSubtitleState({
        ...BASE,
        segment: { id: 'seg_1000', text: '   ' },
      }),
    ).toBeNull();
  });
});

describe('isPageSubtitleState', () => {
  const valid: PageSubtitleState = {
    videoId: 'dQw4w9WgXcQ',
    segmentId: 'seg_1000',
    text: 'Hello there.',
    translation: null,
  };

  it('accepts a normalized payload', () => {
    expect(isPageSubtitleState(valid)).toBe(true);
    expect(
      isPageSubtitleState({ ...valid, translation: 'Xin chào.' }),
    ).toBe(true);
  });

  it('rejects malformed payloads', () => {
    expect(isPageSubtitleState(null)).toBe(false);
    expect(isPageSubtitleState('hello')).toBe(false);
    expect(isPageSubtitleState({ ...valid, videoId: '' })).toBe(false);
    expect(isPageSubtitleState({ ...valid, segmentId: '' })).toBe(false);
    expect(isPageSubtitleState({ ...valid, text: '  ' })).toBe(false);
    expect(isPageSubtitleState({ ...valid, translation: ' ' })).toBe(false);
    expect(isPageSubtitleState({ ...valid, translation: 42 })).toBe(false);
  });

  it('uses a named port that cannot collide with routed messages', () => {
    expect(PAGE_SUBTITLE_PORT).toBe('riff-page-subtitle');
  });
});
