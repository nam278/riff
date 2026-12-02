/**
 * Practice modes (issue #25). A mode is how the learner uses the panel, not
 * which drill technique runs inside it: Luyện is the repeat-after drill,
 * Xem is continuous watching with the transcript.
 *
 * Future techniques (shadowing, dictation) add a mode here plus a picker
 * option and their own playback branch; UI that only cares whether drill
 * controls exist reads `drill`.
 */

import type { Segment } from './messages';

export const PRACTICE_MODES = ['practice', 'watch'] as const;

export type PracticeMode = (typeof PRACTICE_MODES)[number];

export type PracticeModeCapabilities = {
  label: string;
  hint: string;
  /** Show the drill transport, recorder, rating, manual A/B and take review. */
  drill: boolean;
  /** The video plays continuously; Riff never owns the loop. */
  continuousPlayback: boolean;
};

export const PRACTICE_MODE_CAPABILITIES: Record<
  PracticeMode,
  PracticeModeCapabilities
> = {
  practice: {
    label: 'Luyện',
    hint: 'Nghe một câu rồi nhắc lại',
    drill: true,
    continuousPlayback: false,
  },
  watch: {
    label: 'Xem',
    hint: 'Phát liên tục · bấm câu để tua',
    drill: false,
    continuousPlayback: true,
  },
};

export function isPracticeMode(value: unknown): value is PracticeMode {
  return value === 'practice' || value === 'watch';
}

/**
 * The segment under (or most recently passed by) the video clock. Keeping the
 * last segment through short caption gaps avoids a highlight that blinks off
 * between sentences; before the first segment there is nothing to show.
 */
export function playingSegmentId(
  segments: readonly Pick<Segment, 'id' | 'startMs' | 'endMs'>[] | null | undefined,
  timeMs: number,
): string | null {
  if (
    !segments ||
    segments.length === 0 ||
    !Number.isFinite(timeMs) ||
    timeMs < 0
  ) {
    return null;
  }

  let current: string | null = null;
  for (const segment of segments) {
    if (segment.startMs > timeMs) {
      break;
    }
    current = segment.id;
    if (timeMs < segment.endMs) {
      break;
    }
  }
  return current;
}
