/**
 * Manual A/B range math: clamp, default draft, point updates and range
 * selection. Pure; no React, zustand or Chrome imports.
 */

import type { Segment, VideoState } from '@/lib/messages';

import { selectActiveSegment } from './transcript';
import type { LoopRange, ManualDraft } from './types';

/** Manual A/B needs a real span so the loop has something to play. */
export const MIN_MANUAL_SPAN_MS = 500;
export const MANUAL_NUDGE_MS = 100;
export const DEFAULT_MANUAL_SPAN_MS = 5000;

/**
 * Clamp a manual range so B starts at least 500ms after A and stays inside the
 * video. Returns null when the media is too short to hold a riff.
 */
export function normalizeLoopRange(
  startMs: number,
  endMs: number,
  durationMs = 0,
): { startMs: number; endMs: number } | null {
  const duration = Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : 0;
  if (duration > 0 && duration < MIN_MANUAL_SPAN_MS) {
    return null;
  }

  const rawStart = Math.max(0, Math.round(Number.isFinite(startMs) ? startMs : 0));
  const maxStart = duration > 0 ? Math.max(0, duration - MIN_MANUAL_SPAN_MS) : rawStart;
  const start = Math.min(rawStart, maxStart);
  const rawEnd = Math.max(
    start + MIN_MANUAL_SPAN_MS,
    Math.round(Number.isFinite(endMs) ? endMs : start + MIN_MANUAL_SPAN_MS),
  );
  const end = duration > 0 ? Math.min(Math.max(rawEnd, start + MIN_MANUAL_SPAN_MS), duration) : rawEnd;

  return { startMs: start, endMs: end };
}

export function defaultManualDraft(currentTimeMs: number, durationMs: number): ManualDraft {
  const duration = Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : 0;
  const start =
    duration > 0
      ? Math.min(Math.max(0, Math.round(currentTimeMs)), Math.max(0, duration - MIN_MANUAL_SPAN_MS))
      : Math.max(0, Math.round(Number.isFinite(currentTimeMs) ? currentTimeMs : 0));
  const range = normalizeLoopRange(start, start + DEFAULT_MANUAL_SPAN_MS, duration);
  return range ? { aMs: range.startMs, bMs: range.endMs } : { aMs: null, bMs: null };
}

/**
 * Read a just-fetched `GET_VIDEO_STATE` for an A/B point. A reply for another
 * tab or video (a late response after a video change) must not move a point.
 */
export function freshPointMs(
  response: VideoState,
  expected: { tabId: number | null; videoId: string | null },
): number | null {
  if (!response.hasVideo || response.videoId === null) {
    return null;
  }
  if (response.tabId !== expected.tabId || response.videoId !== expected.videoId) {
    return null;
  }
  return Math.max(0, Math.round(response.currentTime * 1000));
}

/** Setting one point moves the other only when the 500ms minimum is violated. */
export function setDraftPoint(
  draft: ManualDraft,
  which: 'a' | 'b',
  ms: number | null,
  durationMs: number,
): ManualDraft {
  const duration = Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : 0;
  const raw = ms === null || !Number.isFinite(ms) ? null : Math.max(0, Math.round(ms));
  let a = draft.aMs;
  let b = draft.bMs;

  if (which === 'a') {
    a = raw === null ? null : duration > 0 ? Math.min(raw, Math.max(0, duration - MIN_MANUAL_SPAN_MS)) : raw;
    if (a !== null && b !== null) {
      b = Math.max(b, a + MIN_MANUAL_SPAN_MS);
      if (duration > 0) {
        b = Math.min(b, duration);
      }
      if (duration > 0 && b - a < MIN_MANUAL_SPAN_MS) {
        a = Math.max(0, duration - MIN_MANUAL_SPAN_MS);
        b = duration;
      }
    }
    return { aMs: a, bMs: b };
  }

  b = raw === null ? null : duration > 0 ? Math.min(raw, duration) : raw;
  if (a !== null && b !== null) {
    b = Math.max(b, a + MIN_MANUAL_SPAN_MS);
    if (duration > 0) {
      b = Math.min(b, duration);
    }
    if (duration > 0 && b - a < MIN_MANUAL_SPAN_MS) {
      a = Math.max(0, duration - MIN_MANUAL_SPAN_MS);
      b = duration;
    }
  }
  return { aMs: a, bMs: b };
}

export function isManualRangeValid(draft: ManualDraft): boolean {
  return (
    draft.aMs !== null &&
    draft.bMs !== null &&
    draft.bMs - draft.aMs >= MIN_MANUAL_SPAN_MS
  );
}

export function selectLoopRange(state: {
  rangeSource: 'segment' | 'manual';
  manualDraft: ManualDraft;
  activeMarkId: string | null;
  segments: Segment[] | null;
  activeSegmentId: string | null;
}): LoopRange | null {
  if (state.rangeSource === 'manual') {
    const { aMs, bMs } = state.manualDraft;
    if (aMs === null || bMs === null || bMs - aMs < MIN_MANUAL_SPAN_MS) {
      return null;
    }
    return {
      id: state.activeMarkId ?? `manual_${aMs}_${bMs}`,
      startMs: aMs,
      endMs: bMs,
      source: 'manual',
    };
  }

  const segment = selectActiveSegment(state);
  if (!segment) {
    return null;
  }
  return {
    id: segment.id,
    startMs: segment.startMs,
    endMs: segment.endMs,
    source: 'segment',
  };
}
