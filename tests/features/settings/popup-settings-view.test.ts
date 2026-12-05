import { describe, expect, it, vi } from 'vitest';

import { popupTranslationSettings } from '@/features/settings/popup-settings-view';
import type { SharedTranslationStatus } from '@/features/translation/translation-status-bridge';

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

function shared(
  overrides: Partial<SharedTranslationStatus> = {},
): SharedTranslationStatus {
  return {
    enabled: true,
    source: 'auto',
    status: 'ready',
    label: 'Sẵn sàng',
    hint: null,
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

  it('falls back to a neutral ready badge when no panel is open', () => {
    const settings = popupTranslationSettings(preference());

    expect(settings.status).toBe('ready');
    expect(settings.label).toBe('Sẵn sàng');
    expect(settings.action).toBeNull();
    expect(settings.progress).toBeNull();
  });

  it('mirrors the open panel status, hint and progress', () => {
    const settings = popupTranslationSettings(
      preference(),
      shared({
        status: 'downloading',
        label: 'Đang tải 42%',
        hint: 'Đang tải gói dịch — giữ side panel mở.',
        progress: 0.42,
      }),
    );

    expect(settings.status).toBe('downloading');
    expect(settings.label).toBe('Đang tải 42%');
    expect(settings.hint).toBe('Đang tải gói dịch — giữ side panel mở.');
    expect(settings.progress).toBe(0.42);
  });

  it('keeps a live null hint instead of the static fallback', () => {
    const settings = popupTranslationSettings(
      preference(),
      shared({ hint: null }),
    );

    expect(settings.hint).toBeNull();
  });

  it('forwards real download and retry actions', () => {
    const actions = { download: vi.fn(), retry: vi.fn() };
    const settings = popupTranslationSettings(
      preference(),
      shared({
        status: 'error',
        label: 'Lỗi dịch',
        hint: 'Không dịch được câu này. Thử lại nhé.',
        action: 'retry',
      }),
      actions,
    );

    expect(settings.action).toBe('retry');
    expect(settings.download).toBe(actions.download);
    expect(settings.retry).toBe(actions.retry);
  });

  it('ignores a panel snapshot for another source or enabled state', () => {
    const wrongSource = popupTranslationSettings(
      preference(),
      shared({ source: 'youtube' }),
    );
    const wrongEnabled = popupTranslationSettings(
      preference(),
      shared({ enabled: false }),
    );

    expect(wrongSource.status).toBe('ready');
    expect(wrongSource.label).toBe('Sẵn sàng');
    expect(wrongSource.hint).toBe(
      'Tự động chọn nguồn; trạng thái dịch của video ở side panel.',
    );
    expect(wrongEnabled.status).toBe('ready');
  });

  it.each([
    [
      'auto',
      'Tự động chọn nguồn; trạng thái dịch của video ở side panel.',
    ],
    ['on-device', 'Dịch trên máy, không gửi chữ ra ngoài.'],
    ['youtube', 'Dùng bản dịch có sẵn của YouTube.'],
    ['ai', 'Gửi câu đang chọn tới provider AI đã cấu hình.'],
  ] as const)('explains the %s source without a live status', (source, hint) => {
    const settings = popupTranslationSettings({ ...preference(), source });

    expect(settings.hint).toBe(hint);
  });
});
