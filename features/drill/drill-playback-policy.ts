/**
 * Pure policy for drill playback, riff transitions and take selection.
 *
 * Kept out of the React hook so the single-speaker and no-auto-play rules can
 * be tested without a DOM/media harness.
 */

export type DrillPlaybackKind = 'take' | 'sequence';
export type DrillPlaybackOwner = 'idle' | DrillPlaybackKind;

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
