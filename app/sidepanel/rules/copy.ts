/**
 * Vietnamese transcript-failure copy. Pure; no React, zustand or Chrome
 * imports.
 */

import type { TranscriptFailureReason } from '@/lib/messages';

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
