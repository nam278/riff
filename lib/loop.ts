/**
 * Pure playback-loop state machine (design spec §7, §12.1).
 *
 * The content script owns the `<video>` element and requestAnimationFrame
 * loop; this module only decides phase transitions and returns explicit
 * actions it executes. No chrome.*, DOM, React, or timers.
 *
 * Timeline per pass:
 *   playing: seek to startMs - 150ms, play until the stop threshold
 *   gap:     pause, seek back to startMs, wait gapMs (wall clock)
 *   done:    pause at startMs after the final gap
 *
 * `repeatIndex` is one-based for direct display: 1..repeats while running,
 * `repeats` once done, 0 when idle. The stop threshold defaults to
 * endMs + 200ms; the content script measures its requestAnimationFrame
 * interval and either passes `frameMs` (the reducer derives the dynamic
 * safety margin) or a finite precomputed `stopAtMs`. Visibility, seek
 * waiting, and `video.play()` rejection stay in the content script.
 */

export const LOOP_LEAD_MS = 150;
export const LOOP_TAIL_MS = 200;
export const MIN_REPEATS = 1;
export const MAX_REPEATS = 9;
export const DEFAULT_REPEATS = 3;
export const MIN_RATE = 0.5;
export const MAX_RATE = 2;
export const MIN_LOOP_SAFETY_MS = 12;
export const MAX_LOOP_SAFETY_MS = 30;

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
   * Defaults to max(1000ms, 0.55 * riff length). Fractional values are
   * rounded to whole milliseconds.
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
  | 'ad'
  | 'autoplay-blocked';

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
   * Explicit stop threshold in media time; finite values win over `frameMs`.
   * Non-finite values are ignored, so a bad reading cannot stall the loop.
   */
  stopAtMs?: number;
  /**
   * Measured requestAnimationFrame interval. When finite and positive, the
   * threshold becomes `endMs + LOOP_TAIL_MS - computeLoopSafetyMs(rate,
   * frameMs)`. Ignored otherwise, falling back to the fixed tail.
   */
  frameMs?: number;
};

/**
 * Clamp a riff end to the media duration (design spec §7.3). `durationMs` may
 * be `null`, `NaN`, or `Infinity` when metadata is missing or the stream is
 * live; those keep the requested end unchanged. A finite duration floors to
 * whole milliseconds, matching the loop config contract.
 */
export function clampLoopEndMs(
  endMs: number,
  durationMs: number | null | undefined,
): number {
  if (
    typeof durationMs !== 'number' ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0
  ) {
    return endMs;
  }
  return Math.min(endMs, Math.floor(durationMs));
}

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

/**
 * Safety margin before the tail-inclusive stop point. One
 * requestAnimationFrame tick advances media time by roughly
 * `frameMs * rate`, so the margin grows with both and is clamped to
 * 12..30ms: room for one frame without cutting audible content. Throws a
 * RangeError for an invalid rate or frame duration; `loopTick` treats an
 * unusable `frameMs` as absent instead.
 */
export function computeLoopSafetyMs(rate: number, frameMs: number): number {
  assertRate(rate);
  if (!Number.isFinite(frameMs) || frameMs <= 0) {
    throw new RangeError('frameMs must be a positive finite number');
  }

  const frameAdvanceMs = frameMs * rate;
  return Math.min(
    MAX_LOOP_SAFETY_MS,
    Math.max(MIN_LOOP_SAFETY_MS, Math.round(frameAdvanceMs)),
  );
}

/**
 * Media-time threshold at which the playing phase must stop: the riff end
 * plus the 200ms tail, minus the dynamic safety margin. The rate comes from
 * the same config `loopSetRate` updates, so there is one source of truth.
 */
export function computeLoopStopAtMs(
  config: { endMs: number; rate?: number },
  frameMs: number,
): number {
  assertInteger(config.endMs, 'endMs', 0);
  return (
    config.endMs +
    LOOP_TAIL_MS -
    computeLoopSafetyMs(config.rate ?? 1, frameMs)
  );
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
    config.gapMs === undefined
      ? Math.max(1000, Math.round((config.endMs - config.startMs) * 0.55))
      : Math.round(config.gapMs);
  assertInteger(gapMs, 'gapMs', 0);

  return {
    startMs: config.startMs,
    endMs: config.endMs,
    rate,
    repeats,
    gapMs,
  };
}

function startActions(startMs: number): LoopAction[] {
  return [
    { type: 'seek', toMs: Math.max(0, startMs - LOOP_LEAD_MS) },
    { type: 'play' },
  ];
}

function resolveStopAtMs(
  state: LoopState,
  options: LoopTickOptions,
): number {
  if (options.stopAtMs !== undefined && Number.isFinite(options.stopAtMs)) {
    return options.stopAtMs;
  }
  if (
    options.frameMs !== undefined &&
    Number.isFinite(options.frameMs) &&
    options.frameMs > 0
  ) {
    return computeLoopStopAtMs(state.config, options.frameMs);
  }
  return state.config.endMs + LOOP_TAIL_MS;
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
        actions: startActions(state.config.startMs),
      };
    }

    const stopAtMs = resolveStopAtMs(state, options);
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
      actions: startActions(state.config.startMs),
    };
  }

  return { state, actions: [] };
}

/**
 * Stops the loop and returns it to idle. Any phase including `done` can be
 * stopped; idle is a no-op. A completed loop keeps `stopReason: 'ended'`:
 * completion is the last meaningful reason and a late stop cannot rewrite
 * it. The caller pauses the video from the action.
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
      stopReason: state.phase === 'done' ? 'ended' : reason,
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
