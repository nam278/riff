/**
 * Guided drill card view model (design spec §8, v1.18).
 *
 * Pure mapping from the drill/recorder state to the three learner-facing
 * steps, the context label and the always-visible status line. The card and
 * the tests use this module; JSX must not duplicate the mapping.
 */

import type { DrillPhase, DrillRating } from './drill';
import { formatTimeMs } from './format';
import {
  recorderErrorMessage,
  type AbaStage,
  type RecorderError,
  type RecorderStage,
} from './recorder';

export type GuidedStep =
  | 'choose-riff'
  | 'listen'
  | 'record'
  | 'compare'
  | 'rated'
  | 'error';

export type GuidedStepKey = 'listen' | 'record' | 'compare';

export const GUIDED_STEPS: readonly { key: GuidedStepKey; label: string }[] = [
  { key: 'listen', label: 'Nghe mẫu' },
  { key: 'record', label: 'Nói lại' },
  { key: 'compare', label: 'So sánh' },
];

/**
 * A missing range always wins: the learner has to place A/B before any step
 * can run. Otherwise the drill phase is the only input.
 */
export function guidedStep(input: {
  hasRange: boolean;
  phase: DrillPhase;
}): GuidedStep {
  if (!input.hasRange) {
    return 'choose-riff';
  }
  switch (input.phase) {
    case 'idle':
    case 'next':
    case 'listening':
    case 'loop':
      return 'listen';
    case 'recording':
    case 'take2':
      return 'record';
    case 'reviewing':
      return 'compare';
    case 'rated':
      return 'rated';
    case 'error':
      return 'error';
  }
}

/** Rated stays on the compare segment of the indicator. */
export function guidedStepIndex(step: GuidedStep): number | null {
  switch (step) {
    case 'listen':
      return 0;
    case 'record':
      return 1;
    case 'compare':
    case 'rated':
      return 2;
    case 'choose-riff':
    case 'error':
      return null;
  }
}

export function guidedContextLabel(input: {
  hasRange: boolean;
  rangeSource: 'segment' | 'manual' | null;
  activeIndex: number;
  total: number;
}): string {
  if (!input.hasRange) {
    return 'Chưa chọn câu';
  }
  if (input.rangeSource === 'manual') {
    return 'A/B thủ công';
  }
  if (input.activeIndex >= 0 && input.total > 0) {
    return `Câu ${input.activeIndex + 1}/${input.total}`;
  }
  return 'Câu đang chọn';
}

export function guidedRangeSummary(
  range: { startMs: number; endMs: number } | null,
): string | null {
  if (!range) {
    return null;
  }
  const seconds = Math.max(
    1,
    Math.round((range.endMs - range.startMs) / 1000),
  );
  return `${formatTimeMs(range.startMs)}–${formatTimeMs(range.endMs)} · ${seconds}s`;
}

export type GuidedStatusInput = {
  step: GuidedStep;
  phase: DrillPhase;
  rating: DrillRating | null;
  reviewed: boolean;
  takeCount: number;
  nextAvailable: boolean;
  recorderStage: RecorderStage;
  recorderError: RecorderError | null;
  micBlocked: boolean;
  samplePlaying: boolean;
  playbackStage: AbaStage;
  playbackError: string | null;
  /** Video-level block (ads/live/no tab); never a missing range. */
  disabledReason: string | null;
  /** Manual A/B is unavailable while the video/transcript is still loading. */
  manualDisabled?: boolean;
};

/**
 * One line, always present. Recorder stages and active playback outrank step
 * guidance because they describe what is happening right now; after that the
 * step copy says exactly what the learner can do next.
 */
export function guidedStatusLine(input: GuidedStatusInput): string {
  switch (input.recorderStage) {
    case 'permission':
      return 'Đang chờ cấp quyền micro…';
    case 'waiting-pause':
      return 'Đang dừng video trước khi thu…';
    case 'arming':
      return 'Đang khởi động micro…';
    case 'recording':
      return 'Đang thu — bấm Dừng khi nói xong.';
    case 'saving':
      return 'Đang lưu bản ghi…';
    case 'idle':
      break;
  }

  if (input.recorderError === 'mic-policy-blocked') {
    // The iframe cannot prompt at all; the card offers the side-panel path.
    return recorderErrorMessage(input.recorderError);
  }
  if (input.micBlocked) {
    return 'Micro đang bị chặn — mở cài đặt micro để cấp quyền.';
  }
  if (input.recorderError) {
    return recorderErrorMessage(input.recorderError);
  }
  if (input.playbackError) {
    return input.playbackError;
  }
  if (input.playbackStage !== 'idle') {
    return input.playbackStage === 'original'
      ? 'Đang phát mẫu…'
      : 'Đang phát bản của bạn…';
  }
  if (input.samplePlaying) {
    return 'Đang phát mẫu…';
  }
  if (input.disabledReason) {
    return input.disabledReason;
  }

  switch (input.step) {
    case 'choose-riff':
      return input.manualDisabled === true
        ? 'Đang tải phụ đề — chờ một chút rồi bấm Đặt A/B.'
        : 'Chưa có câu để luyện — bấm Đặt A/B để chọn đoạn.';
    case 'listen':
      return input.phase === 'listening'
        ? 'Bấm Nghe mẫu để nghe câu này một lượt.'
        : 'Bấm Nghe mẫu để bắt đầu.';
    case 'record':
      return input.phase === 'take2'
        ? 'Bản 2 — bấm Nói lại khi sẵn sàng.'
        : 'Mẫu đã xong — bấm Nói lại khi sẵn sàng.';
    case 'compare':
      if (input.takeCount === 0) {
        return 'Chưa có bản ghi — bấm Nói lại.';
      }
      return input.reviewed
        ? 'Đã nghe bản của bạn — chọn Đạt nếu ổn, hoặc Luyện lại để thử lại.'
        : 'Bản ghi đã sẵn sàng — nghe bản của bạn hoặc Nghe lần lượt, rồi chọn Đạt hay Luyện lại.';
    case 'rated':
      if (input.rating === 'good') {
        return input.nextAvailable
          ? 'Đạt — bấm Câu tiếp.'
          : 'Đạt — đã hết danh sách câu.';
      }
      if (input.rating === 'again') {
        return 'Luyện lại — mở Tuỳ chọn để chọn điểm cần nghe lại.';
      }
      return 'Đã chấm — chọn Câu tiếp hoặc Luyện lại.';
    case 'error':
      return 'Có lỗi khi thu — bấm Thử lại.';
  }
}
