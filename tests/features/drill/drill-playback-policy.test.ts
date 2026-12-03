import { describe, expect, it } from 'vitest';

import {
  hideStopAction,
  playbackDecision,
  sampleStartAction,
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

describe('sample start', () => {
  it('re-arms the drill after retry/next before playing Nghe mẫu', () => {
    expect(sampleStartAction('idle')).toBe('reset');
    expect(sampleStartAction('next')).toBe('reset');
    expect(sampleStartAction('listening')).toBe('reset');
    expect(sampleStartAction('rated')).toBe('reset');
    expect(sampleStartAction('error')).toBe('reset');
    expect(sampleStartAction('loop')).toBe('play');
    expect(sampleStartAction('recording')).toBe('play');
    expect(sampleStartAction('reviewing')).toBe('play');
    expect(sampleStartAction('take2')).toBe('play');
  });
});

describe('take selection', () => {
  it('ignores the active take and selects a different one', () => {
    expect(takeSelectionDecision(1, 1)).toBe('ignore');
    expect(takeSelectionDecision(1, 2)).toBe('select');
    expect(takeSelectionDecision(null, 2)).toBe('select');
  });
});

describe('panel hide', () => {
  it('stops a running take, A/B/A or sample loop in a drill mode', () => {
    for (const loopPhase of ['idle', 'playing', 'gap', 'done'] as const) {
      expect(
        hideStopAction({ drill: true, abaRunning: true, loopPhase }),
      ).toBe('stop');
    }
    expect(
      hideStopAction({ drill: true, abaRunning: false, loopPhase: 'playing' }),
    ).toBe('stop');
    expect(
      hideStopAction({ drill: true, abaRunning: false, loopPhase: 'gap' }),
    ).toBe('stop');
  });

  it('leaves silence and Xem playback alone', () => {
    expect(
      hideStopAction({ drill: true, abaRunning: false, loopPhase: 'idle' }),
    ).toBe('ignore');
    expect(
      hideStopAction({ drill: true, abaRunning: false, loopPhase: 'done' }),
    ).toBe('ignore');
    expect(
      hideStopAction({ drill: false, abaRunning: false, loopPhase: 'playing' }),
    ).toBe('ignore');
    expect(
      hideStopAction({ drill: false, abaRunning: true, loopPhase: 'idle' }),
    ).toBe('ignore');
  });
});
