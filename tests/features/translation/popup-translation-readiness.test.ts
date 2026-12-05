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
    preferVietnameseCaptions: true,
    preferAiOverOnDevice: false,
    player: 'watch',
    ai: null,
    onDevice: null,
    ...overrides,
  };
}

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
        input({ source, player: 'none' }),
      );
      const unknown = popupTranslationReadiness(
        input({ source, player: 'unknown' }),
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

  it('shows the YouTube source ready on a watch page', () => {
    const status = popupTranslationReadiness(input({ source: 'youtube' }));

    expect(status).toMatchObject({
      status: 'ready',
      label: 'YouTube',
      hint: 'Video đang mở dùng phụ đề/bản dịch tiếng Việt của YouTube.',
    });
  });

  it('flags a missing AI key without offering a dead retry', () => {
    const status = popupTranslationReadiness(
      input({
        source: 'ai',
        ai: { configured: false, providerLabel: 'OpenCode Go' },
      }),
    );

    expect(status).toMatchObject({
      status: 'error',
      label: 'Thiếu API key',
      hint:
        'Chưa có API key OpenCode Go. Thêm ở tab AI để dùng nguồn này.',
      action: null,
    });
  });

  it('shows the configured AI provider', () => {
    const status = popupTranslationReadiness(
      input({
        source: 'ai',
        ai: { configured: true, providerLabel: 'OpenCode Go' },
      }),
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
        input({ source: 'on-device', onDevice }),
      );

      expect(status).toMatchObject({
        status: expectedStatus,
        label,
        hint,
        action: null,
      });
    },
  );

  it('describes the auto order with native VI and no AI preference', () => {
    const status = popupTranslationReadiness(input());

    expect(status.label).toBe('Tự động');
    expect(status.hint).toBe(
      'Phụ đề VI có sẵn → YouTube tự dịch → on-device.',
    );
  });

  it('describes AI before YouTube translation when preferred', () => {
    const configured = popupTranslationReadiness(
      input({
        preferAiOverOnDevice: true,
        ai: { configured: true, providerLabel: 'OpenCode Go' },
      }),
    );
    const missing = popupTranslationReadiness(
      input({
        preferAiOverOnDevice: true,
        ai: { configured: false, providerLabel: 'OpenCode Go' },
      }),
    );

    expect(configured.hint).toBe(
      'Phụ đề VI có sẵn → AI (OpenCode Go) → YouTube tự dịch → on-device.',
    );
    expect(missing.hint).toBe(
      'Phụ đề VI có sẵn → AI (chưa có key, bỏ qua) → YouTube tự dịch → on-device.',
    );
  });

  it('skips the native VI step when the preference is off', () => {
    const withoutAi = popupTranslationReadiness(
      input({ preferVietnameseCaptions: false }),
    );
    const withAi = popupTranslationReadiness(
      input({
        preferVietnameseCaptions: false,
        preferAiOverOnDevice: true,
        ai: { configured: true, providerLabel: 'OpenCode Go' },
      }),
    );

    expect(withoutAi.hint).toBe('YouTube tự dịch → on-device.');
    expect(withAi.hint).toBe(
      'AI (OpenCode Go) → YouTube tự dịch → on-device.',
    );
  });

  it('keeps the requested source and enabled state on the row', () => {
    const status = popupTranslationReadiness(
      input({ source: 'youtube', enabled: true }),
    );

    expect(status.enabled).toBe(true);
    expect(status.source).toBe('youtube');
  });
});
