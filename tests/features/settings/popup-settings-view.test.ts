import { describe, expect, it, vi } from 'vitest';

import { popupTranslationSettings } from '@/features/settings/popup-settings-view';
import type { PopupTranslationStatus } from '@/features/translation/popup-translation-readiness';

function preference() {
  return {
    enabled: true,
    source: 'auto' as const,
    preferVietnameseCaptions: true,
    preferAiOverOnDevice: false,
    setEnabled: vi.fn(),
    setSource: vi.fn(),
    setPreferVietnameseCaptions: vi.fn(),
    setPreferAiOverOnDevice: vi.fn(),
  };
}

function readiness(
  overrides: Partial<PopupTranslationStatus> = {},
): PopupTranslationStatus {
  return {
    enabled: true,
    source: 'auto',
    status: 'ready',
    label: 'Tự động',
    hint: 'Phụ đề VI có sẵn → YouTube tự dịch → on-device.',
    action: null,
    progress: null,
    ...overrides,
  };
}

describe('popupTranslationSettings', () => {
  it('keeps the saved preference and setters', () => {
    const pref = preference();
    const settings = popupTranslationSettings(pref);

    expect(settings.enabled).toBe(true);
    expect(settings.source).toBe('auto');
    expect(settings.preferVietnameseCaptions).toBe(true);
    expect(settings.preferAiOverOnDevice).toBe(false);
    expect(settings.setEnabled).toBe(pref.setEnabled);
    expect(settings.setSource).toBe(pref.setSource);
    expect(settings.setPreferVietnameseCaptions).toBe(
      pref.setPreferVietnameseCaptions,
    );
    expect(settings.setPreferAiOverOnDevice).toBe(
      pref.setPreferAiOverOnDevice,
    );
  });

  it('shows checking before the readiness probe resolves', () => {
    const settings = popupTranslationSettings(preference());

    expect(settings.status).toBe('checking');
    expect(settings.label).toBe('Đang kiểm tra');
    expect(settings.action).toBeNull();
    expect(settings.progress).toBeNull();
  });

  it('shows the matching readiness status, label and hint', () => {
    const settings = popupTranslationSettings(
      preference(),
      readiness({
        status: 'downloadable',
        label: 'Cần tải gói',
        hint: 'Cần tải gói dịch Anh → Việt; tải trong side panel → Dịch.',
      }),
    );

    expect(settings.status).toBe('downloadable');
    expect(settings.label).toBe('Cần tải gói');
    expect(settings.hint).toBe(
      'Cần tải gói dịch Anh → Việt; tải trong side panel → Dịch.',
    );
    expect(settings.action).toBeNull();
  });

  it('keeps a null readiness hint instead of the static fallback', () => {
    const settings = popupTranslationSettings(
      preference(),
      readiness({ hint: null }),
    );

    expect(settings.hint).toBeNull();
  });

  it('never exposes a download or retry action from the popup', () => {
    const settings = popupTranslationSettings(
      preference(),
      readiness({
        status: 'error',
        label: 'Thiếu API key',
        hint: 'Chưa có API key.',
      }),
    );

    expect(settings.action).toBeNull();
    expect(settings.download).toBeTypeOf('function');
    expect(settings.retry).toBeTypeOf('function');
  });

  it('ignores a readiness snapshot for another source or enabled state', () => {
    const wrongSource = popupTranslationSettings(
      preference(),
      readiness({ source: 'youtube' }),
    );
    const wrongEnabled = popupTranslationSettings(
      preference(),
      readiness({ enabled: false }),
    );

    expect(wrongSource.status).toBe('checking');
    expect(wrongSource.label).toBe('Đang kiểm tra');
    expect(wrongSource.hint).toBe(
      'Tự động chọn nguồn dịch cho video đang mở.',
    );
    expect(wrongEnabled.status).toBe('checking');
  });

  it.each([
    ['auto', 'Tự động chọn nguồn dịch cho video đang mở.'],
    ['on-device', 'Dịch trên máy, không gửi chữ ra ngoài.'],
    ['youtube', 'Dùng bản dịch/phụ đề có sẵn của YouTube.'],
    ['ai', 'Gửi câu đang chọn tới provider AI đã cấu hình.'],
  ] as const)('explains the %s source before the probe resolves', (source, hint) => {
    const settings = popupTranslationSettings({ ...preference(), source });

    expect(settings.hint).toBe(hint);
  });
});
