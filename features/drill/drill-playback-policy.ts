/**
 * Pure policy for drill playback, riff transitions and take selection.
 *
 * Kept out of the React hook so the single-speaker and no-auto-play rules can
 * be tested without a DOM/media harness.
 */

import type { DrillPhase } from '../../lib/drill';
import type { LoopPhase } from '../../lib/loop';

export type DrillPlaybackKind = 'take' | 'sequence';
export type DrillPlaybackOwner = 'idle' | DrillPlaybackKind;

/**
 * Hiding the side panel must silence everything the drill owns. The sample
 * loop reports through `view.loopPhase`; take-only and A/B/A playback live
 * inside `useDrillPlayback`. Xem keeps its continuous video because the panel
 * has no drill capability there.
 */
export function hideStopAction(input: {
  drill: boolean;
  abaRunning: boolean;
  loopPhase: LoopPhase;
}): 'stop' | 'ignore' {
  if (!input.drill) {
    return 'ignore';
  }
  return input.abaRunning ||
    input.loopPhase === 'playing' ||
    input.loopPhase === 'gap'
    ? 'stop'
    : 'ignore';
}

/**
 * Both explicit commands own the speaker while they run. The same command is
 * ignored (never restarted under the learner); a different command preempts
 * the current one instead of silently doing nothing.
 */
export function playbackDecision(
  owner: DrillPlaybackOwner,
  requested: DrillPlaybackKind,
): 'start' | 'preempt' | 'ignore' {
  if (owner === 'idle') {
    return 'start';
  }
  return owner === requested ? 'ignore' : 'preempt';
}

/**
 * `Nghe mẫu` must arm the machine before playing when the drill is not
 * already in a played/running phase. Retry/next leave the machine on
 * `listening` (silent), so without this reset their sample would finish
 * without ever reaching `record`.
 */
export function sampleStartAction(phase: DrillPhase): 'reset' | 'play' {
  switch (phase) {
    case 'idle':
    case 'next':
    case 'listening':
    case 'rated':
    case 'error':
      return 'reset';
    case 'loop':
    case 'recording':
    case 'reviewing':
    case 'take2':
      return 'play';
  }
}

export type RiffTransition = 'select' | 'retry' | 'next';

/**
 * Clicking a sentence is an explicit "hear this" gesture. Retry and next only
 * choose the riff; the learner starts the sample with Nghe mẫu.
 */
export function transitionPlayback(
  transition: RiffTransition,
): 'play' | 'focus' {
  return transition === 'select' ? 'play' : 'focus';
}

/** Re-selecting the active take must not reset its heard gate. */
export function takeSelectionDecision(
  currentId: number | null,
  nextId: number,
): 'select' | 'ignore' {
  return currentId === nextId ? 'ignore' : 'select';
}
