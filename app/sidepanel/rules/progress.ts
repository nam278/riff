/**
 * Progress and rating math. Pure; no React, zustand or Chrome imports.
 */

import type { Segment } from '@/lib/messages';
import type { Progress, RiffState, RiffStatus } from '@/lib/storage';

export function createDefaultProgress(now: number = Date.now()): Progress {
  return {
    activeSegmentId: null,
    loopMarks: [],
    riffState: {},
    lastOpenedAt: now,
  };
}

export function countPracticed(progress: Progress, segments: Segment[] | null): number {
  if (!segments) {
    return 0;
  }
  return segments.reduce(
    (total, segment) =>
      total + ((progress.riffState[segment.id]?.attempts ?? 0) > 0 ? 1 : 0),
    0,
  );
}

/** Rate slider: 0.5..2.0 in 0.05 steps; null for non-finite input. */
export function clampRate(rate: number): number | null {
  if (!Number.isFinite(rate)) {
    return null;
  }
  const clamped = Math.min(2, Math.max(0.5, rate));
  return Math.round(clamped * 20) / 20;
}

/**
 * Rating accounting for one riff. Kept here so the zustand store only sets
 * state; the side panel's rating UI calls it through `rateRiff`.
 *
 * v1.2 stores one pass per attempt. The legacy `RiffState.repeats` field stays
 * in the storage schema so older progress records keep loading.
 */
export function nextRiffState(
  previous: RiffState | undefined,
  status: RiffStatus,
  now: number,
): RiffState {
  return {
    status,
    repeats: 1,
    attempts: (previous?.attempts ?? 0) + 1,
    goodCount: (previous?.goodCount ?? 0) + (status === 'good' ? 1 : 0),
    lastAt: now,
  };
}
