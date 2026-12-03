/**
 * Playback request and command-copy helpers. Pure; no React, zustand or
 * Chrome imports.
 */

import type { LoopStopReason } from '@/lib/messages';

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
      return 'Đoạn đã chọn không hợp lệ — chọn lại.';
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
