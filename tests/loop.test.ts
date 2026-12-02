import { describe, expect, it } from 'vitest';

import {
  DEFAULT_REPEATS,
  clampLoopEndMs,
  computeLoopSafetyMs,
  computeLoopStopAtMs,
  createLoopState,
  loopSetRate,
  loopStop,
  loopTick,
  type LoopConfig,
  type LoopResult,
} from '../lib/loop';

// Design spec §7: play start-150ms .. end+200ms, then a gap at start,
// default gap = max(1000ms, 0.55 * riff length), repeats 1..9 (default 3).
const CONFIG: LoopConfig = {
  startMs: 1000,
  endMs: 3000,
  repeats: 3,
  gapMs: 1000,
};

const END_WITH_TAIL_MS = 3200;
const START_WITH_LEAD_MS = 850;

function arm(config: LoopConfig = CONFIG, nowMs = 0): LoopResult {
  return loopTick(createLoopState(config), nowMs, 0);
}

describe('clampLoopEndMs', () => {
  it('clamps a riff end that runs past the media duration', () => {
    expect(clampLoopEndMs(12_000, 10_000)).toBe(10_000);
  });

  it('keeps an end inside the media and floors fractional media time', () => {
    expect(clampLoopEndMs(8_000, 10_000)).toBe(8_000);
    expect(clampLoopEndMs(10_000, 9_999.7)).toBe(9_999);
  });

  it('leaves the end alone when the duration is unknown or unusable', () => {
    expect(clampLoopEndMs(12_000, null)).toBe(12_000);
    expect(clampLoopEndMs(12_000, undefined)).toBe(12_000);
    expect(clampLoopEndMs(12_000, Number.NaN)).toBe(12_000);
    expect(clampLoopEndMs(12_000, Number.POSITIVE_INFINITY)).toBe(12_000);
    expect(clampLoopEndMs(12_000, 0)).toBe(12_000);
    expect(clampLoopEndMs(12_000, -1)).toBe(12_000);
  });
});

describe('createLoopState', () => {
  it('derives defaults from the riff length', () => {
    const state = createLoopState({ startMs: 1000, endMs: 5000 });

    expect(state.phase).toBe('playing');
    expect(state.repeatIndex).toBe(1);
    expect(state.phaseStartedAtMs).toBeNull();
    expect(state.stopReason).toBeNull();
    expect(state.config).toEqual({
      startMs: 1000,
      endMs: 5000,
      rate: 1,
      repeats: DEFAULT_REPEATS,
      gapMs: 2200,
    });
  });

  it('keeps the gap at least one second for short riffs', () => {
    expect(
      createLoopState({ startMs: 1000, endMs: 3000 }).config.gapMs,
    ).toBe(1100);
    expect(createLoopState({ startMs: 0, endMs: 1000 }).config.gapMs).toBe(
      1000,
    );
  });

  it('rounds the derived gap to whole milliseconds', () => {
    // 0.55 * 3101ms = 1705.55ms.
    expect(createLoopState({ startMs: 0, endMs: 3101 }).config.gapMs).toBe(
      1706,
    );
  });

  it('rounds a fractional gap instead of rejecting it', () => {
    expect(createLoopState({ ...CONFIG, gapMs: 1100.4 }).config.gapMs).toBe(
      1100,
    );
    expect(createLoopState({ ...CONFIG, gapMs: 1100.5 }).config.gapMs).toBe(
      1101,
    );
  });

  it('rejects invalid configs', () => {
    const invalid: Array<[string, LoopConfig]> = [
      ['negative start', { startMs: -1, endMs: 3000 }],
      ['zero length', { startMs: 1000, endMs: 1000 }],
      ['reversed range', { startMs: 3000, endMs: 1000 }],
      ['fractional start', { startMs: 1000.5, endMs: 3000 }],
      ['zero repeats', { startMs: 1000, endMs: 3000, repeats: 0 }],
      ['ten repeats', { startMs: 1000, endMs: 3000, repeats: 10 }],
      ['fractional repeats', { startMs: 1000, endMs: 3000, repeats: 2.5 }],
      ['slow rate', { startMs: 1000, endMs: 3000, rate: 0.25 }],
      ['fast rate', { startMs: 1000, endMs: 3000, rate: 2.25 }],
      ['non-finite rate', { startMs: 1000, endMs: 3000, rate: Number.NaN }],
      ['negative gap', { startMs: 1000, endMs: 3000, gapMs: -1 }],
      ['non-finite gap', { startMs: 1000, endMs: 3000, gapMs: Number.NaN }],
      [
        'infinite gap',
        { startMs: 1000, endMs: 3000, gapMs: Number.POSITIVE_INFINITY },
      ],
    ];

    for (const [label, config] of invalid) {
      expect(() => createLoopState(config), label).toThrow(RangeError);
    }
  });
});

describe('computeLoopSafetyMs', () => {
  it('clamps the margin to the media time one frame advances', () => {
    expect(computeLoopSafetyMs(0.5, 16)).toBe(12);
    expect(computeLoopSafetyMs(1, 16)).toBe(16);
    expect(computeLoopSafetyMs(2, 16)).toBe(30);
    expect(computeLoopSafetyMs(0.5, 32)).toBe(16);
    expect(computeLoopSafetyMs(1, 32)).toBe(30);
    expect(computeLoopSafetyMs(2, 32)).toBe(30);
  });

  it('rejects a rate or frame duration outside the supported range', () => {
    expect(() => computeLoopSafetyMs(0.25, 16)).toThrow(RangeError);
    expect(() => computeLoopSafetyMs(2.25, 16)).toThrow(RangeError);
    expect(() => computeLoopSafetyMs(Number.NaN, 16)).toThrow(RangeError);
    expect(() => computeLoopSafetyMs(1, 0)).toThrow(RangeError);
    expect(() => computeLoopSafetyMs(1, -16)).toThrow(RangeError);
    expect(() => computeLoopSafetyMs(1, Number.NaN)).toThrow(RangeError);
    expect(() => computeLoopSafetyMs(1, Number.POSITIVE_INFINITY)).toThrow(
      RangeError,
    );
  });

  it('moves the stop threshold earlier as frame and rate grow', () => {
    expect(computeLoopStopAtMs({ endMs: 3000, rate: 0.5 }, 16)).toBe(3188);
    expect(computeLoopStopAtMs({ endMs: 3000, rate: 1 }, 16)).toBe(3184);
    expect(computeLoopStopAtMs({ endMs: 3000, rate: 2 }, 16)).toBe(3170);
    expect(computeLoopStopAtMs({ endMs: 3000, rate: 1 }, 32)).toBe(3170);
  });

  it('validates the riff end', () => {
    expect(() => computeLoopStopAtMs({ endMs: 1000.5 }, 16)).toThrow(
      RangeError,
    );
  });
});

describe('loopTick', () => {
  it('seeks to the lead-in and plays on the first tick', () => {
    const armed = arm(CONFIG, 10);

    expect(armed.actions).toEqual([
      { type: 'seek', toMs: START_WITH_LEAD_MS },
      { type: 'play' },
    ]);
    expect(armed.state.phaseStartedAtMs).toBe(10);
    expect(loopTick(armed.state, 20, 1000).actions).toEqual([]);
  });

  it('runs three repeats, gapping after each pass, then pauses at start', () => {
    let result = arm(CONFIG, 0);
    let state = result.state;

    // End of pass 1 -> gap 1.
    result = loopTick(state, 400, END_WITH_TAIL_MS);
    state = result.state;
    expect(state.phase).toBe('gap');
    expect(state.repeatIndex).toBe(1);
    expect(state.gapEndsAtMs).toBe(1400);
    expect(result.actions).toEqual([
      { type: 'pause' },
      { type: 'seek', toMs: 1000 },
      { type: 'gap', gapMs: 1000, repeatIndex: 1 },
    ]);

    // The gap is wall-clock based, not currentTime based.
    expect(loopTick(state, 1399, 1000)).toEqual({ state, actions: [] });

    // Pass 2 starts after the gap deadline.
    result = loopTick(state, 1400, 1000);
    state = result.state;
    expect(state.phase).toBe('playing');
    expect(state.repeatIndex).toBe(2);
    expect(result.actions).toEqual([
      { type: 'seek', toMs: START_WITH_LEAD_MS },
      { type: 'play' },
    ]);

    result = loopTick(state, 1800, END_WITH_TAIL_MS);
    state = result.state;
    expect(state.phase).toBe('gap');
    expect(state.repeatIndex).toBe(2);

    result = loopTick(state, 2800, 1000);
    state = result.state;
    expect(state.phase).toBe('playing');
    expect(state.repeatIndex).toBe(3);

    result = loopTick(state, 3200, END_WITH_TAIL_MS);
    state = result.state;
    expect(state.phase).toBe('gap');
    expect(state.repeatIndex).toBe(3);

    result = loopTick(state, 4200, 1000);
    state = result.state;
    expect(state.phase).toBe('done');
    expect(state.repeatIndex).toBe(3);
    expect(state.stopReason).toBe('ended');
    expect(state.gapEndsAtMs).toBeNull();
    expect(result.actions).toEqual([
      { type: 'pause' },
      { type: 'seek', toMs: 1000 },
      { type: 'done' },
    ]);
  });

  it('stops mid-loop, returns idle, and ignores later ticks', () => {
    let state = arm(CONFIG).state;
    state = loopTick(state, 400, END_WITH_TAIL_MS).state;
    state = loopTick(state, 1400, 1000).state;

    const stopped = loopStop(state);
    expect(stopped.state.phase).toBe('idle');
    expect(stopped.state.repeatIndex).toBe(0);
    expect(stopped.state.stopReason).toBe('user');
    expect(stopped.state.gapEndsAtMs).toBeNull();
    expect(stopped.actions).toEqual([{ type: 'pause' }]);

    const idleTick = loopTick(stopped.state, 9000, 9000);
    expect(idleTick.state).toBe(stopped.state);
    expect(idleTick.actions).toEqual([]);
  });

  it('reports a hidden-tab stop reason', () => {
    const state = arm(CONFIG).state;

    const stopped = loopStop(state, 'hidden');
    expect(stopped.state.phase).toBe('idle');
    expect(stopped.state.stopReason).toBe('hidden');
    expect(stopped.actions).toEqual([{ type: 'pause' }]);
  });

  it('reports an autoplay-blocked stop reason', () => {
    const state = arm(CONFIG).state;

    const stopped = loopStop(state, 'autoplay-blocked');
    expect(stopped.state.phase).toBe('idle');
    expect(stopped.state.stopReason).toBe('autoplay-blocked');
    expect(stopped.actions).toEqual([{ type: 'pause' }]);
  });

  it('changes rate mid-loop without moving the riff end', () => {
    const state = arm(CONFIG).state;
    const faster = loopSetRate(state, 1.5);

    expect(faster.phase).toBe('playing');
    expect(faster.repeatIndex).toBe(1);
    expect(faster.config.rate).toBe(1.5);
    expect(faster.config.endMs).toBe(CONFIG.endMs);
    expect(state.config.rate).toBe(1);

    expect(loopTick(faster, 100, END_WITH_TAIL_MS - 1).state.phase).toBe(
      'playing',
    );
    expect(loopTick(faster, 200, END_WITH_TAIL_MS).state.phase).toBe('gap');
  });

  it('rejects a rate outside the playback cap', () => {
    const state = arm(CONFIG).state;

    expect(() => loopSetRate(state, 0.49)).toThrow(RangeError);
    expect(() => loopSetRate(state, 2.01)).toThrow(RangeError);
    expect(() => loopSetRate(state, Number.NaN)).toThrow(RangeError);
  });

  it('honours a content-script stop threshold and clamps at the end', () => {
    const state = arm(CONFIG).state;
    const stopAtMs = END_WITH_TAIL_MS - 50;

    expect(
      loopTick(state, 100, stopAtMs - 1, { stopAtMs }).state.phase,
    ).toBe('playing');
    expect(loopTick(state, 100, stopAtMs, { stopAtMs }).state.phase).toBe(
      'gap',
    );
    // Without the override the reducer still stops at end + tail.
    expect(loopTick(state, 100, stopAtMs).state.phase).toBe('playing');
  });

  it('stops earlier when the content script reports a slower frame rate', () => {
    const state = arm(CONFIG).state;

    expect(loopTick(state, 100, 3183, { frameMs: 16 }).state.phase).toBe(
      'playing',
    );
    expect(loopTick(state, 100, 3184, { frameMs: 16 }).state.phase).toBe('gap');
    expect(loopTick(state, 100, 3169, { frameMs: 32 }).state.phase).toBe(
      'playing',
    );
    expect(loopTick(state, 100, 3170, { frameMs: 32 }).state.phase).toBe('gap');
    // An explicit threshold still wins over the frame-derived one.
    expect(
      loopTick(state, 100, 3100, { stopAtMs: 3100, frameMs: 32 }).state.phase,
    ).toBe('gap');
  });

  it('moves the playing threshold with the current rate', () => {
    const slow = loopSetRate(arm(CONFIG).state, 0.5);
    const fast = loopSetRate(arm(CONFIG).state, 2);

    expect(loopTick(slow, 100, 3187, { frameMs: 16 }).state.phase).toBe(
      'playing',
    );
    expect(loopTick(slow, 100, 3188, { frameMs: 16 }).state.phase).toBe('gap');
    expect(loopTick(fast, 100, 3169, { frameMs: 16 }).state.phase).toBe(
      'playing',
    );
    expect(loopTick(fast, 100, 3170, { frameMs: 16 }).state.phase).toBe('gap');
  });

  it('ignores a non-finite stopAtMs instead of stalling the loop', () => {
    const state = arm(CONFIG).state;

    for (const stopAtMs of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      expect(
        loopTick(state, 100, END_WITH_TAIL_MS - 1, { stopAtMs }).state.phase,
        String(stopAtMs),
      ).toBe('playing');
      expect(
        loopTick(state, 100, END_WITH_TAIL_MS, { stopAtMs }).state.phase,
        String(stopAtMs),
      ).toBe('gap');
    }

    // A valid frame margin still applies when the explicit value is unusable.
    expect(
      loopTick(state, 100, 3184, { stopAtMs: Number.NaN, frameMs: 16 }).state
        .phase,
    ).toBe('gap');
  });

  it('falls back to the fixed tail when frameMs is unusable', () => {
    const state = arm(CONFIG).state;

    expect(loopTick(state, 100, 3199, { frameMs: Number.NaN }).state.phase).toBe(
      'playing',
    );
    expect(loopTick(state, 100, 3200, { frameMs: Number.NaN }).state.phase).toBe(
      'gap',
    );
    expect(loopTick(state, 100, 3200, { frameMs: 0 }).state.phase).toBe('gap');
  });

  it('does not double-advance when a late tick lands past the end', () => {
    const state = arm(CONFIG).state;

    const gap = loopTick(state, 100, 9000);
    expect(gap.state.phase).toBe('gap');
    expect(gap.state.repeatIndex).toBe(1);

    const late = loopTick(gap.state, 150, 12000);
    expect(late.state.phase).toBe('gap');
    expect(late.state.repeatIndex).toBe(1);
    expect(late.actions).toEqual([]);
  });

  it('finishes a single repeat after its gap', () => {
    let state = arm({ ...CONFIG, repeats: 1 }).state;
    state = loopTick(state, 100, END_WITH_TAIL_MS).state;
    expect(state.phase).toBe('gap');

    const done = loopTick(state, 1100, 1000);
    expect(done.state.phase).toBe('done');
    expect(done.state.repeatIndex).toBe(1);
    expect(done.state.stopReason).toBe('ended');
    expect(done.actions).toEqual([
      { type: 'pause' },
      { type: 'seek', toMs: 1000 },
      { type: 'done' },
    ]);
  });

  it('finishes a one-shot riff with gapMs 0 on the next tick', () => {
    const reachedGap = loopTick(
      arm({ ...CONFIG, repeats: 1, gapMs: 0 }).state,
      100,
      END_WITH_TAIL_MS,
    );
    const state = reachedGap.state;
    expect(state.phase).toBe('gap');
    expect(reachedGap.actions).toEqual([
      { type: 'pause' },
      { type: 'seek', toMs: 1000 },
      { type: 'gap', gapMs: 0, repeatIndex: 1 },
    ]);

    const done = loopTick(state, 100, 1000);
    expect(done.state.phase).toBe('done');
    expect(done.state.repeatIndex).toBe(1);
    expect(done.actions).toEqual([
      { type: 'pause' },
      { type: 'seek', toMs: 1000 },
      { type: 'done' },
    ]);
  });

  it('runs all nine repeats', () => {
    let state = arm({ ...CONFIG, repeats: 9 }).state;
    let nowMs = 100;

    for (let pass = 1; pass <= 9; pass += 1) {
      const end = loopTick(state, nowMs, END_WITH_TAIL_MS);
      expect(end.state.phase).toBe('gap');
      expect(end.state.repeatIndex).toBe(pass);

      nowMs += 1000;
      state = loopTick(end.state, nowMs, 1000).state;
      nowMs += 100;

      if (pass < 9) {
        expect(state.phase).toBe('playing');
      }
    }

    expect(state.phase).toBe('done');
    expect(state.repeatIndex).toBe(9);
    expect(state.stopReason).toBe('ended');
  });

  it('is terminal once done until stopped', () => {
    let state = arm({ ...CONFIG, repeats: 1 }).state;
    state = loopTick(state, 100, END_WITH_TAIL_MS).state;
    state = loopTick(state, 1100, 1000).state;
    expect(state.phase).toBe('done');

    const doneTick = loopTick(state, 5000, 1000);
    expect(doneTick.state).toBe(state);
    expect(doneTick.actions).toEqual([]);

    const stopped = loopStop(state);
    expect(stopped.state.phase).toBe('idle');
    expect(stopped.state.repeatIndex).toBe(0);
    expect(stopped.actions).toEqual([{ type: 'pause' }]);
  });

  it('keeps the ended reason when a completed loop is stopped', () => {
    let state = arm({ ...CONFIG, repeats: 1 }).state;
    state = loopTick(state, 100, END_WITH_TAIL_MS).state;
    state = loopTick(state, 1100, 1000).state;
    expect(state.phase).toBe('done');
    expect(state.stopReason).toBe('ended');

    const stopped = loopStop(state);
    expect(stopped.state.phase).toBe('idle');
    expect(stopped.state.stopReason).toBe('ended');

    // A late stop reason cannot rewrite the completion result.
    const stoppedHidden = loopStop(state, 'hidden');
    expect(stoppedHidden.state.stopReason).toBe('ended');
  });
});
