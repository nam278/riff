/**
 * Pure playback-loop state machine (design spec §7, §12.1).
 *
 * The content script owns the `<video>` element and requestAnimationFrame
 * loop; this module only decides phase transitions and returns explicit
 * actions it executes. No chrome.*, DOM, React, or timers.
 *
 * Timeline per pass:
 *   playing: seek to startMs - 150ms, play until endMs + 200ms
 *   gap:     pause, seek back to startMs, wait gapMs (wall clock)
 *   done:    pause at startMs after the final gap
 *
 * `repeatIndex` is one-based for direct display: 1..repeats while running,
 * `repeats` once done, 0 when idle. The dynamic safety margin (frame rate,
 * playbackRate) stays in the content script: it may pass `stopAtMs` to
 * `loopTick` and still gets the same transitions.
 */

export const LOOP_LEAD_MS = 150;
export const LOOP_TAIL_MS = 200;
export const MIN_REPEATS = 1;
export const MAX_REPEATS = 9;
export const DEFAULT_REPEATS = 3;
export const MIN_RATE = 0.5;
export const MAX_RATE = 2;

export type LoopConfig = {
  /** Riff start, inclusive, in integer milliseconds. */
  startMs: number;
  /** Riff end, inclusive, in integer milliseconds. */
  endMs: number;
  /** Playback rate, 0.5..2.0. Defaults to 1. */
  rate?: number;
  /** Number of passes, 1..9. Defaults to 3. */
  repeats?: number;
  /**
   * Pause after each pass for the learner to speak.
   * Defaults to max(1000ms, 0.55 * riff length).
   */
  gapMs?: number;
};

export type ResolvedLoopConfig = {
  startMs: number;
  endMs: number;
  rate: number;
  repeats: number;
  gapMs: number;
};

export type LoopPhase = 'idle' | 'playing' | 'gap' | 'done';

export type LoopStopReason =
  | 'user'
  | 'ended'
  | 'video-changed'
  | 'hidden'
  | 'ad';

export type LoopState = {
  phase: LoopPhase;
  config: ResolvedLoopConfig;
  /** One-based current pass (0 idle, `repeats` when done). */
  repeatIndex: number;
  /** Wall-clock time the current phase began; null before the first tick. */
  phaseStartedAtMs: number | null;
  /** Wall-clock deadline for the gap; null outside the gap phase. */
  gapEndsAtMs: number | null;
  stopReason: LoopStopReason | null;
};

/**
 * Commands and notifications for the content script. `play`, `pause`, and
 * `seek` map to video operations; `gap` and `done` are the LOOP_PHASE
 * notifications the script forwards to the side panel.
 */
export type LoopAction =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; toMs: number }
  | { type: 'gap'; gapMs: number; repeatIndex: number }
  | { type: 'done' };

export type LoopResult = {
  state: LoopState;
  actions: LoopAction[];
};

export type LoopTickOptions = {
  /**
   * Content-script stop threshold for the playing phase. Defaults to
   * `endMs + LOOP_TAIL_MS`. The script subtracts its dynamic safety margin
   * from that value.
   */
  stopAtMs?: number;
};

function assertInteger(value: number, name: string, min: number): void {
  if (!Number.isInteger(value)) {
    throw new RangeError(`${name} must be an integer number of milliseconds`);
  }
  if (value < min) {
    throw new RangeError(`${name} must be >= ${min}`);
  }
}

function assertRate(rate: number): void {
  if (!Number.isFinite(rate) || rate < MIN_RATE || rate > MAX_RATE) {
    throw new RangeError(`rate must be between ${MIN_RATE} and ${MAX_RATE}`);
  }
}

function resolveConfig(config: LoopConfig): ResolvedLoopConfig {
  assertInteger(config.startMs, 'startMs', 0);
  assertInteger(config.endMs, 'endMs', 0);
  if (config.endMs <= config.startMs) {
    throw new RangeError('endMs must be greater than startMs');
  }

  const rate = config.rate ?? 1;
  assertRate(rate);

  const repeats = config.repeats ?? DEFAULT_REPEATS;
  if (!Number.isInteger(repeats)) {
    throw new RangeError('repeats must be an integer');
  }
  if (repeats < MIN_REPEATS || repeats > MAX_REPEATS) {
    throw new RangeError(
      `repeats must be between ${MIN_REPEATS} and ${MAX_REPEATS}`,
    );
  }

  const gapMs =
    config.gapMs ??
    Math.max(1000, Math.round((config.endMs - config.startMs) * 0.55));
  assertInteger(gapMs, 'gapMs', 0);

  return {
    startMs: config.startMs,
    endMs: config.endMs,
    rate,
    repeats,
    gapMs,
  };
}

/**
 * Creates a loop that is ready to play. The first `loopTick` emits the
 * initial seek/play actions; creating the state alone touches no video.
 */
export function createLoopState(config: LoopConfig): LoopState {
  return {
    phase: 'playing',
    config: resolveConfig(config),
    repeatIndex: 1,
    phaseStartedAtMs: null,
    gapEndsAtMs: null,
    stopReason: null,
  };
}

/**
 * Advances the loop using the current wall clock and media time. The first
 * tick arms playback; later ticks move playing -> gap -> playing until the
 * final gap moves to `done`.
 */
export function loopTick(
  state: LoopState,
  nowMs: number,
  currentTimeMs: number,
  options: LoopTickOptions = {},
): LoopResult {
  if (state.phase === 'idle' || state.phase === 'done') {
    return { state, actions: [] };
  }

  if (!Number.isFinite(nowMs) || !Number.isFinite(currentTimeMs)) {
    return { state, actions: [] };
  }

  if (state.phase === 'playing') {
    if (state.phaseStartedAtMs === null) {
      return {
        state: { ...state, phaseStartedAtMs: nowMs },
        actions: [
          {
            type: 'seek',
            toMs: Math.max(0, state.config.startMs - LOOP_LEAD_MS),
          },
          { type: 'play' },
        ],
      };
    }

    const stopAtMs = options.stopAtMs ?? state.config.endMs + LOOP_TAIL_MS;
    if (currentTimeMs >= stopAtMs) {
      return {
        state: {
          ...state,
          phase: 'gap',
          phaseStartedAtMs: nowMs,
          gapEndsAtMs: nowMs + state.config.gapMs,
        },
        actions: [
          { type: 'pause' },
          { type: 'seek', toMs: state.config.startMs },
          {
            type: 'gap',
            gapMs: state.config.gapMs,
            repeatIndex: state.repeatIndex,
          },
        ],
      };
    }

    return { state, actions: [] };
  }

  // The gap is measured on the wall clock, not on video currentTime.
  if (state.gapEndsAtMs !== null && nowMs >= state.gapEndsAtMs) {
    if (state.repeatIndex >= state.config.repeats) {
      return {
        state: {
          ...state,
          phase: 'done',
          phaseStartedAtMs: null,
          gapEndsAtMs: null,
          stopReason: 'ended',
        },
        actions: [
          { type: 'pause' },
          { type: 'seek', toMs: state.config.startMs },
          { type: 'done' },
        ],
      };
    }

    return {
      state: {
        ...state,
        phase: 'playing',
        repeatIndex: state.repeatIndex + 1,
        phaseStartedAtMs: nowMs,
        gapEndsAtMs: null,
      },
      actions: [
        {
          type: 'seek',
          toMs: Math.max(0, state.config.startMs - LOOP_LEAD_MS),
        },
        { type: 'play' },
      ],
    };
  }

  return { state, actions: [] };
}

/**
 * Stops the loop and returns it to idle. Any phase including `done` can be
 * stopped; idle is a no-op. The caller pauses the video from the action.
 */
export function loopStop(
  state: LoopState,
  reason: LoopStopReason = 'user',
): LoopResult {
  if (state.phase === 'idle') {
    return { state, actions: [] };
  }

  return {
    state: {
      ...state,
      phase: 'idle',
      repeatIndex: 0,
      phaseStartedAtMs: null,
      gapEndsAtMs: null,
      stopReason: reason,
    },
    actions: [{ type: 'pause' }],
  };
}

/**
 * Applies a playback rate without moving the riff end or restarting the
 * pass. Throws a RangeError outside the 0.5..2.0 cap.
 */
export function loopSetRate(state: LoopState, rate: number): LoopState {
  assertRate(rate);
  return { ...state, config: { ...state.config, rate } };
}
