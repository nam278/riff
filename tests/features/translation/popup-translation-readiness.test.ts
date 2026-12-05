import { describe, expect, it } from 'vitest';

import {
  checkingPopupTranslationStatus,
  popupTranslationReadiness,
  type PopupTranslationReadinessInput,
} from '@/features/translation/popup-translation-readiness';

function input(
  overrides: Partial<PopupTranslationReadinessInput> = {},
): PopupTranslationReadinessInput {
  return {
    enabled: true,
    source: 'auto',
    preferAiOverOnDevice: false,
    player: 'watch',
    youtube: { kind: 'tlang' },
    ai: null,
    onDevice: null,
    ...overrides,
  };
}

const AI = {
  configured: true,
  providerLabel: 'OpenCode Go',
  missing: null,
};
const NO_AI = {
  configured: false,
  providerLabel: 'OpenCode Go',
  missing: 'key' as const,
};

describe('popupTranslationReadiness', () => {
  it('starts with a checking row for the selected source', () => {
    const checking = checkingPopupTranslationStatus('youtube');

    expect(checking).toMatchObject({
      enabled: true,
      source: 'youtube',
      status: 'checking',
      label: 'Đang kiểm tra',
      action: null,
      progress: null,
    });
  });

  it('returns an empty off row when translation is disabled', () => {
    const status = popupTranslationReadiness(input({ enabled: false }));

    expect(status).toMatchObject({
      enabled: false,
      status: 'off',
      label: '',
      hint: null,
    });
  });

  it('asks for a video when no watch page is open', () => {
    for (const source of ['youtube', 'auto'] as const) {
      const none = popupTranslationReadiness(
        input({ source, player: 'none', youtube: null }),
      );
      const unknown = popupTranslationReadiness(
        input({ source, player: 'unknown', youtube: null }),
      );

      expect(none).toMatchObject({
        status: 'off',
        label: 'Chưa có video',
        hint: 'Mở một video YouTube để dùng bản dịch.',
      });
      expect(unknown).toMatchObject({
        status: 'off',
        label: 'Chưa có video',
        hint: 'Không đọc được video đang mở. Mở một tab YouTube rồi thử lại.',
      });
    }
  });

  it('shows the explicit YouTube native track', () => {
    const status = popupTranslationReadiness(
      input({ source: 'youtube', youtube: { kind: 'native' } }),
    );

    expect(status).toMatchObject({
      status: 'ready',
      label: 'YouTube',
      hint: 'Đang dùng phụ đề tiếng Việt có sẵn của video.',
    });
  });

  it('shows the explicit YouTube tlang provenance', () => {
    const status = popupTranslationReadiness(
      input({ source: 'youtube', youtube: { kind: 'tlang' } }),
    );

    expect(status).toMatchObject({
      status: 'ready',
      label: 'YouTube',
      hint: 'YouTube tự dịch từ phụ đề tiếng Anh (tlang=vi).',
    });
  });

  it('shows the explicit YouTube failure reason', () => {
    const status = popupTranslationReadiness(
      input({
        source: 'youtube',
        youtube: { kind: 'failure', reason: 'no-captions' },
      }),
    );

    expect(status).toMatchObject({
      status: 'error',
      label: 'Lỗi dịch',
      hint: 'Video không có phụ đề để dịch.',
    });
  });

  it('does not claim a source when the YouTube probe is unknown', () => {
    const status = popupTranslationReadiness(
      input({ source: 'youtube', youtube: { kind: 'unknown' } }),
    );

    expect(status).toMatchObject({
      status: 'off',
      label: 'Chưa kiểm tra được',
      hint: 'Không tải được phụ đề YouTube để kiểm tra. Mở video rồi thử lại.',
    });
  });

  it('flags a missing AI key without offering a dead retry', () => {
    const status = popupTranslationReadiness(
      input({ source: 'ai', ai: NO_AI, youtube: null }),
    );

    expect(status).toMatchObject({
      status: 'error',
      label: 'Thiếu API key',
      hint:
        'Chưa có API key OpenCode Go. Thêm ở tab AI để dùng nguồn này.',
      action: null,
    });
  });

  it('asks for the endpoint instead of a key for the manual provider', () => {
    const status = popupTranslationReadiness(
      input({
        source: 'ai',
        ai: {
          configured: false,
          providerLabel: 'Tự cấu hình (OpenAI-compatible)',
          missing: 'config',
        },
        youtube: null,
      }),
    );

    expect(status).toMatchObject({
      status: 'error',
      label: 'Chưa cấu hình AI',
      hint: 'Nhập Base URL và Model ID ở tab AI để dùng nguồn này.',
    });
  });

  it('shows the configured AI provider', () => {
    const status = popupTranslationReadiness(
      input({ source: 'ai', ai: AI, youtube: null }),
    );

    expect(status).toMatchObject({
      status: 'ready',
      label: 'AI',
      hint:
        'Gửi câu đang chọn tới OpenCode Go; câu trước làm ngữ cảnh.',
    });
  });

  it.each([
    [
      'available',
      'ready',
      'On-device',
      'Gói dịch Anh → Việt đã sẵn sàng; không gửi chữ ra ngoài.',
    ],
    [
      'downloadable',
      'downloadable',
      'Cần tải gói',
      'Cần tải gói dịch Anh → Việt; tải trong side panel → Dịch.',
    ],
    [
      'downloading',
      'downloading',
      'Đang tải gói',
      'Chrome đang tải gói dịch Anh → Việt.',
    ],
    [
      'unavailable',
      'unavailable',
      'Không khả dụng',
      'Máy chưa có gói dịch Anh → Việt. Chọn nguồn khác hoặc thử lại sau.',
    ],
    [
      'unsupported',
      'unsupported',
      'Không hỗ trợ',
      'Trình duyệt chưa hỗ trợ dịch on-device. Dùng Chrome 138+ hoặc Edge 148+.',
    ],
    [
      'unknown',
      'checking',
      'Đang kiểm tra',
      'Đang kiểm tra gói dịch on-device…',
    ],
  ] as const)(
    'maps the on-device %s state',
    (onDevice, expectedStatus, label, hint) => {
      const status = popupTranslationReadiness(
        input({ source: 'on-device', onDevice, youtube: null }),
      );

      expect(status).toMatchObject({
        status: expectedStatus,
        label,
        hint,
        action: null,
      });
    },
  );

  it('resolves Tự động to a native VI YouTube track', () => {
    const status = popupTranslationReadiness(
      input({ youtube: { kind: 'native' } }),
    );

    expect(status).toMatchObject({
      status: 'ready',
      label: 'YouTube',
      hint: 'Đang dùng phụ đề tiếng Việt có sẵn của video.',
    });
  });

  it('resolves Tự động to YouTube tlang and shows the exact provenance', () => {
    const status = popupTranslationReadiness(
      input({ youtube: { kind: 'tlang' } }),
    );

    expect(status).toMatchObject({
      status: 'ready',
      label: 'YouTube',
      hint: 'YouTube tự dịch từ phụ đề tiếng Anh (tlang=vi).',
    });
  });

  it('resolves Tự động to AI when preferred and configured', () => {
    const status = popupTranslationReadiness(
      input({
        preferAiOverOnDevice: true,
        ai: AI,
        youtube: { kind: 'tlang' },
      }),
    );

    expect(status).toMatchObject({
      status: 'ready',
      label: 'AI',
      hint: 'AI sẽ dịch trước; YouTube tự dịch từ phụ đề tiếng Anh (tlang=vi) làm fallback.',
    });
  });

  it('keeps YouTube tlang when AI is preferred but has no key', () => {
    const status = popupTranslationReadiness(
      input({
        preferAiOverOnDevice: true,
        ai: NO_AI,
        youtube: { kind: 'tlang' },
      }),
    );

    expect(status).toMatchObject({
      label: 'YouTube',
      hint: 'YouTube tự dịch từ phụ đề tiếng Anh (tlang=vi).',
    });
  });

  it.each([
    'not-translatable',
    'empty-track',
    'parse-failed',
    'fetch-failed',
  ] as const)('falls back to AI after a %s YouTube failure', (reason) => {
    const status = popupTranslationReadiness(
      input({
        preferAiOverOnDevice: true,
        ai: AI,
        youtube: { kind: 'failure', reason },
      }),
    );

    expect(status).toMatchObject({
      status: 'ready',
      label: 'AI',
      hint: 'YouTube không có bản dịch phù hợp; AI sẽ dịch.',
    });
  });

  it('falls back to on-device when the English track exists', () => {
    const available = popupTranslationReadiness(
      input({
        youtube: { kind: 'failure', reason: 'not-translatable' },
        onDevice: 'available',
      }),
    );
    const downloadable = popupTranslationReadiness(
      input({
        youtube: { kind: 'failure', reason: 'not-translatable' },
        onDevice: 'downloadable',
      }),
    );
    const unavailable = popupTranslationReadiness(
      input({
        youtube: { kind: 'failure', reason: 'not-translatable' },
        onDevice: 'unsupported',
      }),
    );
    const unknown = popupTranslationReadiness(
      input({
        youtube: { kind: 'failure', reason: 'not-translatable' },
        onDevice: 'unknown',
      }),
    );

    expect(available).toMatchObject({
      status: 'ready',
      label: 'On-device',
      hint: 'Video này không có bản dịch tiếng Việt. Đang dịch trên máy.',
    });
    expect(downloadable).toMatchObject({
      status: 'downloadable',
      label: 'Cần tải gói',
      hint: 'Video này không có bản dịch tiếng Việt. Cần tải gói on-device trong side panel → Dịch.',
    });
    expect(unavailable).toMatchObject({
      status: 'error',
      label: 'Không có nguồn dịch',
      hint: 'Video này không có bản dịch tiếng Việt. On-device cũng không khả dụng.',
    });
    expect(unknown).toMatchObject({
      status: 'checking',
      label: 'Đang kiểm tra',
      hint: 'Video này không có bản dịch tiếng Việt. Đang kiểm tra gói dịch on-device…',
    });
  });

  it('does not claim AI or on-device when the video has no captions', () => {
    for (const reason of [
      'no-captions',
      'blocked',
      'login-required',
      'live-unsupported',
    ] as const) {
      const status = popupTranslationReadiness(
        input({
          preferAiOverOnDevice: true,
          ai: AI,
          youtube: { kind: 'failure', reason },
          onDevice: 'available',
        }),
      );

      expect(status).toMatchObject({
        status: 'error',
        label: 'Không có nguồn dịch',
        action: null,
      });
      expect(status.hint).not.toContain('AI');
      expect(status.hint).not.toContain('on-device');
    }
  });

  it('treats a no-video failure as still settling', () => {
    const status = popupTranslationReadiness(
      input({ youtube: { kind: 'failure', reason: 'no-video' } }),
    );

    expect(status).toMatchObject({
      status: 'off',
      label: 'Chưa rõ nguồn',
      hint: 'Không kiểm tra được phụ đề YouTube; mở video rồi thử lại.',
    });
  });

  it('does not claim a source when the Tự động probe is unknown', () => {
    const status = popupTranslationReadiness(
      input({ youtube: { kind: 'unknown' } }),
    );

    expect(status).toMatchObject({
      status: 'off',
      label: 'Chưa rõ nguồn',
      hint: 'Không kiểm tra được phụ đề YouTube; mở video rồi thử lại.',
    });
  });

  it('stays checking while the YouTube probe is still null', () => {
    const status = popupTranslationReadiness(input({ youtube: null }));

    expect(status).toMatchObject({
      status: 'checking',
      label: 'Đang kiểm tra',
      hint: 'Đang kiểm tra phụ đề YouTube…',
    });
  });

  it('keeps the requested source and enabled state on the row', () => {
    const status = popupTranslationReadiness(
      input({ source: 'youtube', enabled: true, youtube: { kind: 'tlang' } }),
    );

    expect(status.enabled).toBe(true);
    expect(status.source).toBe('youtube');
  });
});
