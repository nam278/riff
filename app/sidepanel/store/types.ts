/**
 * Side-panel store contracts. Types only; the runtime lives in
 * `create-store.ts`.
 */

import type { LoopPhase } from '@/lib/loop';
import type {
  LoopEvent,
  RouteErrorCode,
  Segment,
  TranscriptFailureReason,
  TranscriptResult,
  VideoState,
} from '@/lib/messages';
import type {
  LoopMark,
  Progress,
  RiffStatus,
  VideoRecord,
} from '@/lib/storage';

import type {
  ManualDraft,
  PanelStatus,
  RangeSource,
  VideoMeta,
} from '../rules/types';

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
  rate: number;
  loopPhase: LoopPhase;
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
  setRate: (rate: number) => void;
  setLoopPhase: (phase: LoopPhase) => void;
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
