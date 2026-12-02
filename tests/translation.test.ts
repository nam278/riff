import { describe, expect, it, vi } from 'vitest';

import {
  TRANSLATION_SOURCE_LANG,
  TRANSLATION_TARGET_LANG,
  createTranslatorClient,
  onDeviceStatusCopy,
  readTranslatorPort,
  type TranslatorCreateOptions,
  type TranslatorPort,
} from '../lib/translation';

const OPTIONS = {
  sourceLanguage: TRANSLATION_SOURCE_LANG,
  targetLanguage: TRANSLATION_TARGET_LANG,
};

function fakePort(overrides: Partial<TranslatorPort> = {}): TranslatorPort {
  return {
    availability: vi.fn(async () => 'available' as const),
    create: vi.fn(async () => ({ translate: vi.fn(async (text: string) => `vi:${text}`) })),
    ...overrides,
  };
}

describe('readTranslatorPort', () => {
  it('returns null when the global Translator API is absent or incomplete', () => {
    expect(readTranslatorPort(undefined)).toBeNull();
    expect(readTranslatorPort({})).toBeNull();
    expect(readTranslatorPort({ Translator: {} })).toBeNull();
    expect(
      readTranslatorPort({ Translator: { availability: () => 'available' } }),
    ).toBeNull();
    expect(
      readTranslatorPort({ Translator: { create: () => ({}) } }),
    ).toBeNull();
  });

  it('binds the global availability and create methods', async () => {
    const availability = vi.fn(async () => 'available' as const);
    const create = vi.fn(async () => ({
      translate: async (text: string) => `vi:${text}`,
    }));
    const port = readTranslatorPort({ Translator: { availability, create } });

    expect(port).not.toBeNull();
    await expect(port?.availability(OPTIONS)).resolves.toBe('available');
    const translator = await port?.create(OPTIONS);
    await expect(translator?.translate('hello')).resolves.toBe('vi:hello');
    expect(availability).toHaveBeenCalledWith(OPTIONS);
    expect(create).toHaveBeenCalledWith(OPTIONS);
  });
});

describe('onDeviceStatusCopy', () => {
  it('offers a download action when the model needs a user gesture', () => {
    expect(onDeviceStatusCopy('downloadable')).toMatchObject({
      label: 'Cần tải gói',
      action: 'download',
    });
  });

  it('shows download progress and hides the action while downloading', () => {
    const copy = onDeviceStatusCopy('downloading', 0.42);
    expect(copy.label).toBe('Đang tải 42%');
    expect(copy.action).toBeNull();
  });

  it('explains unsupported and unavailable browsers with a retry', () => {
    expect(onDeviceStatusCopy('unsupported')).toMatchObject({
      action: 'retry',
    });
    expect(onDeviceStatusCopy('unsupported').hint).toContain('chưa hỗ trợ');
    expect(onDeviceStatusCopy('unavailable')).toMatchObject({
      action: 'retry',
    });
  });

  it('labels a ready translation and a failed one', () => {
    expect(onDeviceStatusCopy('ready')).toEqual({
      label: 'On-device',
      hint: null,
      action: null,
    });
    expect(onDeviceStatusCopy('error')).toMatchObject({
      label: 'Lỗi dịch',
      action: 'retry',
    });
  });
});

describe('createTranslatorClient', () => {
  it('reports availability for the English to Vietnamese pair', async () => {
    const port = fakePort({ availability: vi.fn(async () => 'downloadable' as const) });
    const client = createTranslatorClient(port);

    await expect(client.availability()).resolves.toBe('downloadable');
    expect(port.availability).toHaveBeenCalledWith(OPTIONS);
  });

  it('creates once, reports progress, and reuses the translator', async () => {
    let progressListener: ((event: { loaded: number }) => void) | null = null;
    const create = vi.fn(async (options: TranslatorCreateOptions) => {
      options.monitor?.({
        addEventListener: (_type, listener) => {
          progressListener = listener;
        },
      });
      progressListener?.({ loaded: 0.25 });
      return { translate: vi.fn(async (text: string) => `vi:${text}`) };
    });
    const port = fakePort({ create: create as TranslatorPort['create'] });
    const client = createTranslatorClient(port);
    const onProgress = vi.fn();

    await client.ensure(onProgress);
    await client.ensure(onProgress);

    expect(create).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenCalledWith(0.25);
    await expect(client.translate('hello')).resolves.toBe('vi:hello');
  });

  it('clears a failed create so a retry can try again', async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error('activation required'))
      .mockResolvedValueOnce({ translate: async (text: string) => `vi:${text}` });
    const client = createTranslatorClient(
      fakePort({ create: create as TranslatorPort['create'] }),
    );

    await expect(client.ensure()).rejects.toThrow('activation required');
    await expect(client.translate('hello')).resolves.toBe('vi:hello');
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('resets and destroys the translator after a translate failure', async () => {
    const destroy = vi.fn();
    const translate = vi
      .fn()
      .mockRejectedValueOnce(new Error('model crashed'))
      .mockResolvedValueOnce('vi:hello');
    const create = vi.fn(async () => ({ destroy, translate }));
    const client = createTranslatorClient(
      fakePort({ create: create as TranslatorPort['create'] }),
    );

    await expect(client.translate('hello')).rejects.toThrow('model crashed');
    expect(destroy).toHaveBeenCalledTimes(1);

    await expect(client.translate('hello')).resolves.toBe('vi:hello');
    expect(create).toHaveBeenCalledTimes(2);
  });
});
