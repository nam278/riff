/**
 * Pure side-panel presentation rules (design spec §7.1, §9, §12.1).
 *
 * No React, no zustand, no Chrome. `store.ts` keeps the mutable snapshot; this
 * module owns the range math, playback request, progress derivation and the
 * Vietnamese copy maps. Vitest covers both through `tests/sidepanel-store.test.ts`.
 */

import type { DrillPhase } from '../../lib/drill';

export { retryFocusHint } from '../../lib/cues';
export { canStartTake2 } from '../../lib/drill';

import type {
  LoopStopReason,
  Segment,
  TranscriptFailureReason,
  TranscriptFormat,
  TranscriptTrackKind,
  VideoState,
} from '../../lib/messages';
import type {
  Progress,
  RiffState,
  RiffStatus,
  VideoRecord,
} from '../../lib/storage';

/** Manual A/B needs a real span so the loop has something to play. */
export const MIN_MANUAL_SPAN_MS = 500;
export const MANUAL_NUDGE_MS = 100;
export const DEFAULT_MANUAL_SPAN_MS = 5000;

export type PanelStatus =
  | 'no-youtube-tab'
  | 'content-unavailable'
  | 'no-video'
  | 'live-unsupported'
  | 'loading'
  | 'ready'
  | 'manual'
  | 'error';

export type RangeSource = 'segment' | 'manual';

export type VideoMeta = {
  videoId: string;
  title: string;
  channel: string;
  durationMs: number;
  thumbnailUrl: string;
  track: TranscriptTrackKind;
  lang: string;
  format: TranscriptFormat;
  parserVersion: number;
};

export type ManualDraft = {
  aMs: number | null;
  bMs: number | null;
};

export type LoopRange = {
  id: string;
  startMs: number;
  endMs: number;
  source: RangeSource;
};

export function createDefaultProgress(now: number = Date.now()): Progress {
  return {
    activeSegmentId: null,
    loopMarks: [],
    riffState: {},
    lastOpenedAt: now,
  };
}

/**
 * v1.2 plays a riff once and leaves repetition to the learner. Keep the
 * content-loop contract unchanged: one pass, no learner gap.
 */
export function oneShotPlayback(
  range: { startMs: number; endMs: number },
  rate: number,
): {
  startMs: number;
  endMs: number;
  rate: number;
  repeats: 1;
  gapMs: 0;
} {
  return {
    startMs: range.startMs,
    endMs: range.endMs,
    rate,
    repeats: 1,
    gapMs: 0,
  };
}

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

export function selectLoopRange(state: {
  rangeSource: RangeSource;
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

export function loopStoppedMessage(reason: LoopStopReason): string | null {
  switch (reason) {
    case 'user':
      return null;
    case 'ended':
      return 'Video đã kết thúc.';
    case 'video-changed':
      return 'Video đã đổi — panel đã reset.';
    case 'hidden':
      return 'Tab bị ẩn — loop tạm dừng.';
    case 'ad':
      return 'Đang quảng cáo — loop tạm dừng.';
    case 'autoplay-blocked':
      return 'Trình duyệt chặn tự phát — bấm Play trên YouTube một lần rồi thử lại.';
    default:
      return 'Loop đã dừng.';
  }
}

export type TranscriptFailureCopy = {
  title: string;
  description: string;
  tone: 'warning' | 'destructive';
};

export function transcriptFailureCopy(reason: TranscriptFailureReason): TranscriptFailureCopy {
  switch (reason) {
    case 'no-captions':
      return {
        title: 'Video không có phụ đề tiếng Anh',
        description:
          'Vẫn luyện được bằng A/B: tua video rồi đặt điểm bắt đầu và kết thúc bên dưới.',
        tone: 'warning',
      };
    case 'empty-track':
      return {
        title: 'Track phụ đề trống',
        description:
          'YouTube trả về track rỗng. Đặt A/B thủ công để tiếp tục luyện.',
        tone: 'warning',
      };
    case 'parse-failed':
      return {
        title: 'Không đọc được phụ đề',
        description:
          'Định dạng caption không khớp. Đặt A/B thủ công để tiếp tục luyện.',
        tone: 'warning',
      };
    case 'fetch-failed':
      return {
        title: 'Không tải được phụ đề',
        description:
          'Kết nối tới YouTube lỗi hoặc bị chặn. Đặt A/B thủ công để tiếp tục luyện.',
        tone: 'warning',
      };
    case 'not-translatable':
      return {
        title: 'Video không có bản dịch tiếng Việt',
        description:
          'Track tiếng Anh của video này không cho phép dịch. Bạn vẫn luyện được bằng phụ đề gốc.',
        tone: 'warning',
      };
    case 'blocked':
      return {
        title: 'YouTube chặn lấy phụ đề',
        description:
          'Video có thể cần đăng nhập hoặc mở trực tiếp trên YouTube. Bạn vẫn có thể đặt A/B thủ công.',
        tone: 'destructive',
      };
    case 'login-required':
      return {
        title: 'Video cần đăng nhập',
        description:
          'Đăng nhập YouTube trên tab này để lấy phụ đề, hoặc luyện bằng A/B thủ công.',
        tone: 'destructive',
      };
    case 'live-unsupported':
      return {
        title: 'Video live chưa hỗ trợ',
        description:
          'Loop cần video có thể tua. Hãy mở một video đã phát xong hoặc bản ghi.',
        tone: 'destructive',
      };
    case 'no-video':
      return {
        title: 'Không tìm thấy video',
        description: 'Tab này không còn video đang phát. Mở một video YouTube khác.',
        tone: 'destructive',
      };
  }
}

export function commandErrorMessage(error: string): string {
  switch (error) {
    case 'hidden':
      return 'Tab đang ẩn — quay lại tab YouTube rồi thử lại.';
    case 'no-video':
      return 'Không tìm thấy video trên tab.';
    case 'live-unsupported':
      return 'Video live chưa hỗ trợ.';
    case 'ad':
      return 'Đang quảng cáo — thử lại sau vài giây.';
    case 'invalid-riff':
      return 'Đoạn riff không hợp lệ — chọn lại.';
    case 'invalid-rate':
      return 'Tốc độ không hợp lệ.';
    case 'invalid-seek':
      return 'Không tua được tới câu này.';
    case 'autoplay-blocked':
      return 'Trình duyệt chặn tự phát — bấm Play trên YouTube rồi thử lại.';
    case 'play-failed':
      return 'Không phát được video — bấm Play trên YouTube rồi thử lại.';
    default:
      return `Không chạy được lệnh (${error}).`;
  }
}
