/**
 * Chrome Translator API adapter (design spec v1.2, ticket #16).
 *
 * Pure TypeScript: the browser global is injected as a small port so Vitest
 * can exercise the client without Chrome. The client owns the cached
 * translator instance, model download progress, and retry after a failed
 * create/translate. No text leaves the device.
 */

export const TRANSLATION_SOURCE_LANG = 'en';
export const TRANSLATION_TARGET_LANG = 'vi';

export type TranslatorAvailability =
  | 'unavailable'
  | 'downloadable'
  | 'downloading'
  | 'available';

export type TranslatorLanguageOptions = {
  sourceLanguage: string;
  targetLanguage: string;
};

export type TranslatorMonitor = {
  addEventListener(
    type: 'downloadprogress',
    listener: (event: { loaded: number }) => void,
  ): void;
};

export type TranslatorCreateOptions = TranslatorLanguageOptions & {
  monitor?: (monitor: TranslatorMonitor) => void;
};

export type TranslatorLike = {
  translate(text: string): Promise<string>;
  destroy?(): void;
};

/** The subset of the global `Translator` namespace Riff uses. */
export type TranslatorPort = {
  availability(options: TranslatorLanguageOptions): Promise<TranslatorAvailability>;
  create(options: TranslatorCreateOptions): Promise<TranslatorLike>;
};

export type TranslatorClient = {
  availability(): Promise<TranslatorAvailability>;
  /** Create (or reuse) the EN→VI translator; `onProgress` is 0..1. */
  ensure(onProgress?: (loaded: number) => void): Promise<TranslatorLike>;
  translate(text: string): Promise<string>;
  reset(): void;
};

/**
 * Card-level status for the on-device source. `downloadable` is the resting
 * state when the model needs a user gesture; `downloading` only applies while
 * `ensure()` is reporting progress.
 */
export type OnDeviceTranslationStatus =
  | 'off'
  | 'checking'
  | 'unsupported'
  | 'unavailable'
  | 'downloadable'
  | 'downloading'
  | 'ready'
  | 'error';

export type TranslationStatusCopy = {
  label: string;
  hint: string | null;
  action: 'download' | 'retry' | null;
};

/** Vietnamese copy for the translation card's status row (ticket #16). */
export function onDeviceStatusCopy(
  status: OnDeviceTranslationStatus,
  progress: number | null = null,
): TranslationStatusCopy {
  switch (status) {
    case 'off':
      return { label: '', hint: null, action: null };
    case 'checking':
      return {
        label: 'Đang kiểm tra',
        hint: 'Đang kiểm tra gói dịch on-device…',
        action: null,
      };
    case 'unsupported':
      return {
        label: 'Không hỗ trợ',
        hint: 'Trình duyệt chưa hỗ trợ dịch on-device. Dùng Chrome 138+ hoặc Edge 148+ để dịch trên máy.',
        action: 'retry',
      };
    case 'unavailable':
      return {
        label: 'Không khả dụng',
        hint: 'Máy chưa có gói dịch Anh → Việt. Thử lại sau hoặc chọn nguồn khác.',
        action: 'retry',
      };
    case 'downloadable':
      return {
        label: 'Cần tải gói',
        hint: 'Cần tải gói dịch Anh → Việt để dịch ngay trên máy.',
        action: 'download',
      };
    case 'downloading': {
      const percent = Math.round(
        Math.min(1, Math.max(0, progress ?? 0)) * 100,
      );
      return {
        label: `Đang tải ${percent}%`,
        hint: 'Đang tải gói dịch — giữ side panel mở.',
        action: null,
      };
    }
    case 'ready':
      return { label: 'On-device', hint: null, action: null };
    case 'error':
      return {
        label: 'Lỗi dịch',
        hint: 'Không dịch được câu này. Thử lại nhé.',
        action: 'retry',
      };
  }
}

const OPTIONS: TranslatorLanguageOptions = {
  sourceLanguage: TRANSLATION_SOURCE_LANG,
  targetLanguage: TRANSLATION_TARGET_LANG,
};

/**
 * Bind `self.Translator` into the injectable port. An absent or partial
 * global is reported as null, never a throw, so the side panel can show a
 * plain "not supported" hint.
 */
export function readTranslatorPort(value: unknown): TranslatorPort | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const candidate = (value as { Translator?: unknown }).Translator;
  if (
    !candidate ||
    (typeof candidate !== 'object' && typeof candidate !== 'function')
  ) {
    return null;
  }

  const availability = (candidate as { availability?: unknown }).availability;
  const create = (candidate as { create?: unknown }).create;
  if (typeof availability !== 'function' || typeof create !== 'function') {
    return null;
  }

  return {
    availability: (options) =>
      (
        availability as (
          options: TranslatorLanguageOptions,
        ) => Promise<TranslatorAvailability>
      ).call(candidate, options),
    create: (options) =>
      (
        create as (options: TranslatorCreateOptions) => Promise<TranslatorLike>
      ).call(candidate, options),
  };
}

export function createTranslatorClient(port: TranslatorPort): TranslatorClient {
  let instance: TranslatorLike | null = null;
  let creating: Promise<TranslatorLike> | null = null;
  let generation = 0;

  const availability = async (): Promise<TranslatorAvailability> => {
    try {
      return await port.availability(OPTIONS);
    } catch {
      return 'unavailable';
    }
  };

  const ensure = async (
    onProgress?: (loaded: number) => void,
  ): Promise<TranslatorLike> => {
    if (instance) {
      return instance;
    }
    if (creating) {
      return creating;
    }

    const currentGeneration = generation;
    const options: TranslatorCreateOptions = { ...OPTIONS };
    if (onProgress) {
      options.monitor = (monitor) => {
        monitor.addEventListener('downloadprogress', (event) => {
          onProgress(event.loaded);
        });
      };
    }

    creating = port
      .create(options)
      .then((created) => {
        if (currentGeneration === generation) {
          instance = created;
        } else {
          created.destroy?.();
        }
        return created;
      })
      .finally(() => {
        if (currentGeneration === generation) {
          creating = null;
        }
      });

    return creating;
  };

  const reset = () => {
    generation += 1;
    const current = instance;
    instance = null;
    creating = null;
    try {
      current?.destroy?.();
    } catch {
      // A destroyed/closed translator is already unusable.
    }
  };

  const translate = async (text: string): Promise<string> => {
    const translator = await ensure();
    try {
      return await translator.translate(text);
    } catch (error) {
      reset();
      throw error;
    }
  };

  return { availability, ensure, translate, reset };
}
