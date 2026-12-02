/**
 * Side-panel UI store (design spec §9, §11, §12.1).
 *
 * Zustand is glue only: it holds the video snapshot, transcript, loop settings,
 * manual A/B draft and the persisted `Progress`. Range math and copy maps stay
 * in `rules.ts`; every transition here is a plain function, so Vitest can
 * exercise it through `createRiffStore()` without React or Chrome. Chrome calls
 * stay in the hooks.
 *
 * Slices:
 *   video    — tab/video identity, playback snapshot, transcript status
 *   loop     — active riff, manual A/B draft, repeats/rate/gap
 *   progress — `progress:<videoId>` data and its readiness
 *
 * The three slices share one `create()` object so an action can read across
 * them (for example, transcript application reads the persisted progress).
 * Clamps, range math and rating accounting live in `rules.ts`; actions only
 * call those helpers and `set()` the result.
 */

import { create } from 'zustand';

import type { LoopPhase } from '../../lib/loop';
import type {
  LoopEvent,
  RouteErrorCode,
  Segment,
  TranscriptFailureReason,
  TranscriptResult,
  VideoState,
} from '../../lib/messages';
import {
  DEFAULT_SETTINGS,
  type GapMode,
  type LoopMark,
  type Progress,
  type RiffStatus,
  type VideoRecord,
} from '../../lib/storage';

import {
  MIN_MANUAL_SPAN_MS,
  clampRate,
  clampRepeats,
  createDefaultProgress,
  defaultManualDraft,
  nextRiffState,
  setDraftPoint,
  type ManualDraft,
  type PanelStatus,
  type RangeSource,
  type VideoMeta,
} from './rules';

export * from './rules';

/** The data half of the store. Actions are defined below. */
export type RiffData = {
  status: PanelStatus;
  tabId: number | null;
  /**
   * True while the mic-permission tab owns the active tab. The poll pins
   * `tabId` then, so switching to the permission tab cannot look like the
   * YouTube tab disappeared and reset the drill.
   */
  permissionPageOpen: boolean;
  videoId: string | null;
  video: VideoMeta | null;
  segments: Segment[] | null;
  failure: TranscriptFailureReason | null;
  routeError: RouteErrorCode | null;
  currentTimeMs: number;
  durationMs: number;
  paused: boolean;
  isAd: boolean;
  isLive: boolean;
  transcriptLoading: boolean;

  activeSegmentId: string | null;
  activeMarkId: string | null;
  rangeSource: RangeSource;
  manualDraft: ManualDraft;
  repeats: number;
  rate: number;
  gapMode: GapMode;
  loopPhase: LoopPhase;
  loopRepeatIndex: number;
  loopRepeats: number;
  /** Monotonic count of completed loops; A/B/A waits on this signal. */
  loopDoneCount: number;

  progress: Progress;
  progressReady: boolean;
};

export type VideoSyncResult = {
  /** The panel state was cleared; the caller must load transcript/progress. */
  reset: boolean;
};

export type RiffActions = {
  applyVideoState: (state: VideoState) => VideoSyncResult;
  markNoYouTubeTab: () => void;
  markContentUnavailable: () => void;
  markRouteError: (code: RouteErrorCode) => void;
  resetForVideoChange: () => void;
  beginTranscriptLoad: (videoId: string) => void;
  applyTranscript: (result: Extract<TranscriptResult, { ok: true }>) => void;
  applyCachedTranscript: (record: VideoRecord) => void;
  applyTranscriptFailure: (reason: TranscriptFailureReason) => void;
  selectRiff: (segmentId: string) => void;
  setRepeats: (repeats: number) => void;
  setRate: (rate: number) => void;
  setGapMode: (mode: GapMode) => void;
  setLoopPhase: (phase: LoopPhase, repeatIndex?: number, repeats?: number) => void;
  setPermissionPageOpen: (open: boolean) => void;
  applyLoopEvent: (event: LoopEvent) => void;
  setManualPoint: (which: 'a' | 'b', ms: number | null) => void;
  nudgeManualPoint: (which: 'a' | 'b', deltaMs: number) => void;
  selectLoopMark: (markId: string) => void;
  addLoopMark: (mark: LoopMark) => void;
  removeLoopMark: (markId: string) => void;
  setProgress: (progress: Progress) => void;
  progressFailed: () => void;
  /** Rated after the A/B/A review; attempts/goodCount live in `Progress`. */
  recordRiffStatus: (segmentId: string, status: RiffStatus) => void;
};

export type RiffStore = RiffData & RiffActions;

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests and UI)
// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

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
    repeats: DEFAULT_SETTINGS.defaultRepeats,
    rate: DEFAULT_SETTINGS.defaultRate,
    gapMode: DEFAULT_SETTINGS.gapMode,
    loopPhase: 'idle',
    loopRepeatIndex: 0,
    loopRepeats: 0,
    loopDoneCount: 0,

    progress: createDefaultProgress(),
    progressReady: false,
  };
}

function keepPreferences(state: RiffData): Pick<RiffData, 'repeats' | 'rate' | 'gapMode'> {
  return {
    repeats: state.repeats,
    rate: state.rate,
    gapMode: state.gapMode,
  };
}

function resetForVideoChange(state: RiffData, overrides: Partial<RiffData>): RiffData {
  return {
    ...createInitialRiffData(),
    ...keepPreferences(state),
    tabId: state.tabId,
    // A loop waiter started before the change must not lose its baseline.
    loopDoneCount: state.loopDoneCount,
    ...overrides,
  };
}

function metaFromTranscript(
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

function metaFromRecord(record: VideoRecord): VideoMeta {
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

function pickActiveSegmentId(segments: Segment[], preferred: string | null): string | null {
  if (preferred !== null && segments.some((segment) => segment.id === preferred)) {
    return preferred;
  }
  return segments[0]?.id ?? null;
}

export function createRiffStore() {
  return create<RiffStore>()((set, get) => ({
    ...createInitialRiffData(),

    applyVideoState(videoState) {
      const state = get();
      const tabId = videoState.tabId;
      const videoId = videoState.videoId;
      const currentTimeMs = Math.max(
        0,
        Math.round(Number.isFinite(videoState.currentTime) ? videoState.currentTime * 1000 : 0),
      );
      const durationMs = Math.max(
        0,
        Math.round(Number.isFinite(videoState.duration) ? videoState.duration * 1000 : 0),
      );
      const identityChanged = state.tabId !== tabId || state.videoId !== videoId;
      const noVideo = !videoState.hasVideo || videoId === null;

      if (noVideo) {
        if (
          state.status === 'no-video' &&
          state.tabId === tabId &&
          state.videoId === null
        ) {
          set({
            currentTimeMs,
            durationMs,
            paused: videoState.paused,
            isAd: videoState.isAd,
            isLive: videoState.isLive,
          });
          return { reset: false };
        }

        set({
          ...resetForVideoChange(state, {
            status: 'no-video',
            tabId,
            videoId: null,
            currentTimeMs,
            durationMs,
            paused: videoState.paused,
            isAd: videoState.isAd,
            isLive: videoState.isLive,
            transcriptLoading: false,
          }),
        });
        return { reset: true };
      }

      if (identityChanged) {
        set({
          ...resetForVideoChange(state, {
            status: videoState.isLive ? 'live-unsupported' : 'loading',
            tabId,
            videoId,
            currentTimeMs,
            durationMs,
            paused: videoState.paused,
            isAd: videoState.isAd,
            isLive: videoState.isLive,
            transcriptLoading: !videoState.isLive,
          }),
        });
        return { reset: true };
      }

      set({
        currentTimeMs,
        durationMs,
        paused: videoState.paused,
        isAd: videoState.isAd,
        isLive: videoState.isLive,
        ...(videoState.isLive && state.status !== 'live-unsupported'
          ? {
              status: 'live-unsupported' as const,
              transcriptLoading: false,
              segments: null,
              video: null,
              failure: null,
              activeSegmentId: null,
              rangeSource: 'segment' as const,
              manualDraft: { aMs: null, bMs: null },
            }
          : {}),
      });
      return { reset: false };
    },

    markNoYouTubeTab() {
      const state = get();
      if (state.status === 'no-youtube-tab' && state.videoId === null) {
        return;
      }
      set({
        ...resetForVideoChange(state, {
          status: 'no-youtube-tab',
          tabId: null,
          videoId: null,
          currentTimeMs: 0,
          durationMs: 0,
          paused: true,
          isAd: false,
          isLive: false,
          transcriptLoading: false,
        }),
      });
    },

    markContentUnavailable() {
      const state = get();
      if (state.status === 'content-unavailable' && state.videoId === null) {
        return;
      }
      set({
        ...resetForVideoChange(state, {
          status: 'content-unavailable',
          tabId: null,
          videoId: null,
          currentTimeMs: 0,
          durationMs: 0,
          paused: true,
          isAd: false,
          isLive: false,
          transcriptLoading: false,
        }),
      });
    },

    markRouteError(code) {
      const state = get();
      set({
        ...resetForVideoChange(state, {
          status: 'error',
          routeError: code,
          transcriptLoading: false,
        }),
      });
    },

    resetForVideoChange() {
      const state = get();
      set({
        ...resetForVideoChange(state, {
          status: 'loading',
          transcriptLoading: true,
        }),
      });
    },

    beginTranscriptLoad(videoId) {
      const state = get();
      if (state.videoId !== videoId || state.isLive) {
        return;
      }
      set({
        status: 'loading',
        transcriptLoading: true,
        failure: null,
        routeError: null,
        segments: null,
        video: null,
        activeSegmentId: null,
        activeMarkId: null,
        rangeSource: 'segment',
        manualDraft: { aMs: null, bMs: null },
        loopPhase: 'idle',
        loopRepeatIndex: 0,
        loopRepeats: 0,
      });
    },

    applyTranscript(result) {
      const state = get();
      if (state.videoId !== result.videoId) {
        return;
      }
      if (result.segments.length === 0) {
        get().applyTranscriptFailure('empty-track');
        return;
      }

      const activeSegmentId = pickActiveSegmentId(
        result.segments,
        state.progress.activeSegmentId,
      );
      set({
        status: 'ready',
        segments: result.segments,
        video: metaFromTranscript(result),
        failure: null,
        routeError: null,
        transcriptLoading: false,
        durationMs:
          result.durationMs > 0 ? Math.round(result.durationMs) : state.durationMs,
        activeSegmentId,
        activeMarkId: null,
        rangeSource: 'segment',
        manualDraft: { aMs: null, bMs: null },
        loopPhase: 'idle',
        loopRepeatIndex: 0,
        loopRepeats: 0,
        progress: {
          ...state.progress,
          activeSegmentId,
          lastOpenedAt: Date.now(),
        },
      });
    },

    applyCachedTranscript(record) {
      const state = get();
      if (state.videoId !== record.videoId) {
        return;
      }
      if (record.transcript.segments.length === 0) {
        get().applyTranscriptFailure('empty-track');
        return;
      }

      const activeSegmentId = pickActiveSegmentId(
        record.transcript.segments,
        state.progress.activeSegmentId,
      );
      set({
        status: 'ready',
        segments: record.transcript.segments,
        video: metaFromRecord(record),
        failure: null,
        routeError: null,
        transcriptLoading: false,
        durationMs: record.durationMs > 0 ? Math.round(record.durationMs) : state.durationMs,
        activeSegmentId,
        activeMarkId: null,
        rangeSource: 'segment',
        manualDraft: { aMs: null, bMs: null },
        loopPhase: 'idle',
        loopRepeatIndex: 0,
        loopRepeats: 0,
        progress: {
          ...state.progress,
          activeSegmentId,
          lastOpenedAt: Date.now(),
        },
      });
    },

    applyTranscriptFailure(reason) {
      const state = get();
      const manual = reason !== 'no-video' && reason !== 'live-unsupported';
      const draft = manual ? defaultManualDraft(state.currentTimeMs, state.durationMs) : { aMs: null, bMs: null };
      const status: PanelStatus =
        reason === 'no-video'
          ? 'no-video'
          : reason === 'live-unsupported'
            ? 'live-unsupported'
            : 'manual';

      set({
        status,
        failure: reason,
        routeError: null,
        transcriptLoading: false,
        segments: null,
        videoId: reason === 'no-video' ? null : state.videoId,
        video: reason === 'live-unsupported' ? state.video : null,
        activeSegmentId: null,
        activeMarkId: null,
        rangeSource: manual ? 'manual' : 'segment',
        manualDraft: draft,
        loopPhase: 'idle',
        loopRepeatIndex: 0,
        loopRepeats: 0,
        progress: { ...state.progress, activeSegmentId: null },
      });
    },

    selectRiff(segmentId) {
      const state = get();
      if (!state.segments?.some((segment) => segment.id === segmentId)) {
        return;
      }
      set({
        activeSegmentId: segmentId,
        activeMarkId: null,
        rangeSource: 'segment',
        loopPhase: 'idle',
        loopRepeatIndex: 0,
        loopRepeats: 0,
        progress: {
          ...state.progress,
          activeSegmentId: segmentId,
          lastOpenedAt: Date.now(),
        },
      });
    },

    setRepeats(repeats) {
      const clamped = clampRepeats(repeats);
      if (clamped === null) {
        return;
      }
      set({ repeats: clamped });
    },

    setRate(rate) {
      const clamped = clampRate(rate);
      if (clamped === null) {
        return;
      }
      set({ rate: clamped });
    },

    setGapMode(gapMode) {
      set({ gapMode });
    },

    setLoopPhase(phase, repeatIndex = 0, repeats = 0) {
      if (phase === 'idle') {
        set({ loopPhase: 'idle', loopRepeatIndex: 0, loopRepeats: 0 });
        return;
      }
      set({
        loopPhase: phase,
        loopRepeatIndex: Math.max(0, Math.round(repeatIndex)),
        loopRepeats: Math.max(0, Math.round(repeats)),
      });
    },

    setPermissionPageOpen(open) {
      set({ permissionPageOpen: open });
    },

    applyLoopEvent(event) {
      switch (event.type) {
        case 'LOOP_PHASE':
          set({
            loopPhase: event.phase,
            loopRepeatIndex: event.repeatIndex,
            loopRepeats: event.repeats,
            loopDoneCount:
              get().loopDoneCount + (event.phase === 'done' ? 1 : 0),
            paused: event.phase !== 'playing' ? true : get().paused,
          });
          break;
        case 'LOOP_STOPPED':
          set({ loopPhase: 'idle', loopRepeatIndex: 0, loopRepeats: 0 });
          break;
        case 'VIDEO_CHANGED':
          set({ loopPhase: 'idle', loopRepeatIndex: 0, loopRepeats: 0 });
          break;
      }
    },

    setManualPoint(which, ms) {
      const state = get();
      set({
        manualDraft: setDraftPoint(state.manualDraft, which, ms, state.durationMs),
        rangeSource: 'manual',
        activeMarkId: null,
        loopPhase: 'idle',
        loopRepeatIndex: 0,
        loopRepeats: 0,
      });
    },

    nudgeManualPoint(which, deltaMs) {
      const state = get();
      const current = which === 'a' ? state.manualDraft.aMs : state.manualDraft.bMs;
      if (current === null) {
        return;
      }
      state.setManualPoint(which, current + deltaMs);
    },

    selectLoopMark(markId) {
      const state = get();
      const mark = state.progress.loopMarks.find((candidate) => candidate.id === markId);
      if (!mark) {
        return;
      }
      set({
        manualDraft: { aMs: mark.startMs, bMs: mark.endMs },
        rangeSource: 'manual',
        activeMarkId: mark.id,
        loopPhase: 'idle',
        loopRepeatIndex: 0,
        loopRepeats: 0,
      });
    },

    addLoopMark(mark) {
      if (mark.endMs - mark.startMs < MIN_MANUAL_SPAN_MS) {
        return;
      }
      const state = get();
      const existing = state.progress.loopMarks.find(
        (candidate) =>
          candidate.startMs === mark.startMs && candidate.endMs === mark.endMs,
      );
      const saved: LoopMark = existing
        ? { ...existing, label: mark.label ?? existing.label }
        : mark;
      const loopMarks = existing
        ? state.progress.loopMarks.map((candidate) =>
            candidate.id === existing.id ? saved : candidate,
          )
        : [...state.progress.loopMarks, saved];

      set({
        progress: {
          ...state.progress,
          loopMarks,
          lastOpenedAt: Date.now(),
        },
        manualDraft: { aMs: saved.startMs, bMs: saved.endMs },
        rangeSource: 'manual',
        activeMarkId: saved.id,
        loopPhase: 'idle',
        loopRepeatIndex: 0,
        loopRepeats: 0,
      });
    },

    removeLoopMark(markId) {
      const state = get();
      set({
        progress: {
          ...state.progress,
          loopMarks: state.progress.loopMarks.filter((mark) => mark.id !== markId),
          lastOpenedAt: Date.now(),
        },
        activeMarkId: state.activeMarkId === markId ? null : state.activeMarkId,
      });
    },

    setProgress(progress) {
      const state = get();
      const activeSegmentId = state.segments
        ? pickActiveSegmentId(state.segments, progress.activeSegmentId)
        : progress.activeSegmentId;
      set({
        progress: {
          ...progress,
          activeSegmentId,
          lastOpenedAt: Date.now(),
        },
        progressReady: true,
        activeSegmentId,
      });
    },

    progressFailed() {
      set({ progressReady: false });
    },

    /**
     * The rating UI calls this after the A/B/A review, once per Đạt/Chưa.
     */
    recordRiffStatus(segmentId, status) {
      const state = get();
      if (!segmentId) {
        return;
      }
      const next = nextRiffState(
        state.progress.riffState[segmentId],
        status,
        state.repeats,
        Date.now(),
      );
      set({
        progress: {
          ...state.progress,
          riffState: {
            ...state.progress.riffState,
            [segmentId]: next,
          },
          lastOpenedAt: Date.now(),
        },
      });
    },
  }));
}

/** Single app-wide store; tests use `createRiffStore()` for isolation. */
export const useRiffStore = createRiffStore();
