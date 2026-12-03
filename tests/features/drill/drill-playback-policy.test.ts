import { describe, expect, it } from 'vitest';

import {
  playbackDecision,
  takeSelectionDecision,
  transitionPlayback,
} from '@/features/drill/drill-playback-policy';

describe('drill playback arbitration', () => {
  it('starts while idle, ignores the same command, preempts the other', () => {
    expect(playbackDecision('idle', 'take')).toBe('start');
    expect(playbackDecision('idle', 'sequence')).toBe('start');
    expect(playbackDecision('take', 'take')).toBe('ignore');
    expect(playbackDecision('sequence', 'sequence')).toBe('ignore');
    expect(playbackDecision('take', 'sequence')).toBe('preempt');
    expect(playbackDecision('sequence', 'take')).toBe('preempt');
  });
});

describe('riff transition playback', () => {
  it('auto-plays only an explicit sentence click', () => {
    expect(transitionPlayback('select')).toBe('play');
    expect(transitionPlayback('retry')).toBe('focus');
    expect(transitionPlayback('next')).toBe('focus');
  });
});

describe('take selection', () => {
  it('ignores the active take and selects a different one', () => {
    expect(takeSelectionDecision(1, 1)).toBe('ignore');
    expect(takeSelectionDecision(1, 2)).toBe('select');
    expect(takeSelectionDecision(null, 2)).toBe('select');
  });
});
