import { describe, expect, it, vi } from 'vitest';

import { popupTranslationSettings } from '@/features/settings/popup-settings-view';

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

  it('shows settings only, never a live video translation status', () => {
    const settings = popupTranslationSettings(preference());

    expect(settings.status).toBe('ready');
    expect(settings.label).toBe('');
    expect(settings.action).toBeNull();
    expect(settings.progress).toBeNull();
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
