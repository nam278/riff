/**
 * Initial store data and reset helpers. Pure; no React or Chrome imports.
 */

import type {
  Segment,
  TranscriptResult,
} from '@/lib/messages';
import {
  DEFAULT_SETTINGS,
  type VideoRecord,
} from '@/lib/storage';

import { createDefaultProgress, type VideoMeta } from '../rules';
import type { RiffData } from './types';

export function createInitialRiffData(): RiffData {
  return {
    status: 'loading',
    tabId: null,
    permissionPageOpen: false,
    videoId: null,
    video: null,
    segments: null,
    failure: null,
    routeError: null,
    currentTimeMs: 0,
    durationMs: 0,
    paused: true,
    isAd: false,
    isLive: false,
    transcriptLoading: false,

    activeSegmentId: null,
    activeMarkId: null,
    rangeSource: 'segment',
    manualDraft: { aMs: null, bMs: null },
    rate: DEFAULT_SETTINGS.defaultRate,
    loopPhase: 'idle',
    loopDoneCount: 0,

    progress: createDefaultProgress(),
    progressReady: false,
  };
}

function keepPreferences(state: RiffData): Pick<RiffData, 'rate'> {
  return {
    rate: state.rate,
  };
}

export function resetRiffDataForVideoChange(
  state: RiffData,
  overrides: Partial<RiffData>,
): RiffData {
  return {
    ...createInitialRiffData(),
    ...keepPreferences(state),
    tabId: state.tabId,
    // A loop waiter started before the change must not lose its baseline.
    loopDoneCount: state.loopDoneCount,
    ...overrides,
  };
}

export function metaFromTranscript(
  result: Extract<TranscriptResult, { ok: true }>,
): VideoMeta {
  return {
    videoId: result.videoId,
    title: result.title,
    channel: result.channel,
    durationMs: Math.max(0, Math.round(result.durationMs)),
    thumbnailUrl: result.thumbnailUrl,
    track: result.track,
    lang: result.lang,
    format: result.format,
    parserVersion: result.parserVersion,
  };
}

export function metaFromRecord(record: VideoRecord): VideoMeta {
  return {
    videoId: record.videoId,
    title: record.title,
    channel: record.channel,
    durationMs: Math.max(0, Math.round(record.durationMs)),
    thumbnailUrl: record.thumbnailUrl,
    track: record.transcript.track,
    lang: record.transcript.lang,
    format: record.transcript.format,
    parserVersion: record.transcript.parserVersion,
  };
}

export function pickActiveSegmentId(
  segments: Segment[],
  preferred: string | null,
): string | null {
  if (preferred !== null && segments.some((segment) => segment.id === preferred)) {
    return preferred;
  }
  return segments[0]?.id ?? null;
}
