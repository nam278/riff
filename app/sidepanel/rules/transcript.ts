/**
 * Transcript loading and drill-gating decisions. Pure; no React, zustand or
 * Chrome imports.
 */

import type { DrillPhase } from '@/lib/drill';
import type { Segment } from '@/lib/messages';
import type { VideoRecord } from '@/lib/storage';

import type { PanelStatus } from './types';

/** A cache hit paints at once and then refreshes quietly in the background. */
export type TranscriptLoadPlan =
  | { mode: 'cache'; record: VideoRecord }
  | { mode: 'fetch' };

export function planTranscriptLoad(cached: VideoRecord | null): TranscriptLoadPlan {
  return cached ? { mode: 'cache', record: cached } : { mode: 'fetch' };
}

export function selectActiveSegment(state: {
  segments: Segment[] | null;
  activeSegmentId: string | null;
}): Segment | null {
  if (!state.segments || !state.activeSegmentId) {
    return null;
  }
  return state.segments.find((segment) => segment.id === state.activeSegmentId) ?? null;
}

/** Next riff in transcript order; null at the end or without a transcript. */
export function nextSegmentId(
  segments: Segment[] | null,
  activeId: string | null,
): string | null {
  if (!segments || segments.length === 0) {
    return null;
  }
  const index = segments.findIndex((segment) => segment.id === activeId);
  if (index < 0) {
    return segments[0]?.id ?? null;
  }
  return segments[index + 1]?.id ?? null;
}

/**
 * The transport record CTA and its handler share this decision. A/B/A owns
 * playback while it runs: a take started then would keep the pair's `<audio>`
 * in the microphone and play the closing original mid-take. Take 2 remains
 * available once the pair ends, so the recovery path after a failed take is
 * unaffected.
 */
export function canStartRecording(input: {
  controlsDisabled: boolean;
  hasRange: boolean;
  recorderActive: boolean;
  abaRunning: boolean;
  micBlocked: boolean;
  drillPhase: DrillPhase;
  recordingStarted: boolean;
  resumePhase: DrillPhase | null;
}): boolean {
  if (
    input.controlsDisabled ||
    !input.hasRange ||
    input.recorderActive ||
    input.abaRunning
  ) {
    return false;
  }
  if (input.drillPhase === 'recording') {
    return !input.recordingStarted;
  }
  if (input.drillPhase === 'take2') {
    return true;
  }
  return (
    input.drillPhase === 'error' &&
    !input.micBlocked &&
    (input.resumePhase === 'recording' || input.resumePhase === 'take2')
  );
}

/**
 * While the mic-permission tab owns the active tab, pin the poll to the
 * session's YouTube tab. Without the pin the active-tab fallback resolves the
 * permission page, looks like "no video", and resets the drill (which also
 * closes the permission page). Outside that flow, keep following the active
 * tab so a new YouTube tab still takes over the panel.
 */
export function pollTabId(state: {
  permissionPageOpen: boolean;
  tabId: number | null;
}): number | undefined {
  return state.permissionPageOpen ? state.tabId ?? undefined : undefined;
}

/**
 * A transcript load must not start while a pre-roll/mid-roll ad owns the
 * player; the poll retries it once the ad clears.
 */
export function shouldLoadVideoNow(input: {
  reset: boolean;
  hasVideo: boolean;
  videoId: string | null;
  isLive: boolean;
  isAd: boolean;
}): boolean {
  return (
    input.reset &&
    input.hasVideo &&
    input.videoId !== null &&
    !input.isLive &&
    !input.isAd
  );
}

/**
 * When an ad clears, recover only the initial load that was deferred because
 * the ad owned the player. `status`/`transcriptLoading` are the discriminator:
 * a `manual` fallback also has `segments:null`, but re-loading it would wipe
 * the learner's A/B marks and retry a permanent transcript failure.
 */
export function shouldLoadAfterAd(input: {
  wasAd: boolean;
  isAd: boolean;
  videoId: string | null;
  isLive: boolean;
  status: PanelStatus;
  transcriptLoading: boolean;
  segments: Segment[] | null;
}): boolean {
  const awaitingTranscript =
    input.status === 'loading' || input.transcriptLoading;
  return (
    input.wasAd &&
    !input.isAd &&
    input.videoId !== null &&
    !input.isLive &&
    awaitingTranscript &&
    (input.segments === null || input.segments.length === 0)
  );
}
