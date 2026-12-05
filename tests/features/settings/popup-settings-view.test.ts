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
    expect(settings.hint).toBeNull();
    expect(settings.action).toBeNull();
    expect(settings.progress).toBeNull();
  });
});
