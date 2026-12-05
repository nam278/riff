/**
 * Popup translation readiness (post-v1.22).
 *
 * The popup has no riff/video session, so it cannot mirror the side panel's
 * live riff status. Instead it reports the readiness of the selected source
 * for the active tab: player presence, AI key configured, and on-device pack
 * availability. This is a real, read-only probe — it never sends text to a
 * provider, starts a download, or asks for a translation.
 *
 * Pure so Vitest covers every branch without Chrome, React or the Translator.
 */

import type {
  RiffTranslationStatus,
  TranslationSource,
  TranslatorAvailability,
} from '@/lib/translation';

/** What the active tab says about the current YouTube player. */
export type PopupPlayerState = 'watch' | 'none' | 'unknown';

/** On-device probe result; `unsupported` means no Translator API at all. */
export type PopupOnDeviceState =
  | TranslatorAvailability
  | 'unsupported'
  | 'unknown';

export type PopupAiState = {
  configured: boolean;
  providerLabel: string;
};

export type PopupTranslationReadinessInput = {
  enabled: boolean;
  source: TranslationSource;
  preferVietnameseCaptions: boolean;
  preferAiOverOnDevice: boolean;
  player: PopupPlayerState;
  ai: PopupAiState | null;
  onDevice: PopupOnDeviceState | null;
};

/** The slice of `TranslationSettings` the popup can fill from a probe. */
export type PopupTranslationStatus = {
  enabled: boolean;
  source: TranslationSource;
  status: RiffTranslationStatus;
  label: string;
  hint: string | null;
  action: 'download' | 'retry' | null;
  progress: number | null;
};

const NO_ACTION = {
  action: null,
  progress: null,
} as const;

function status(
  input: PopupTranslationReadinessInput,
  copy: {
    status: RiffTranslationStatus;
    label: string;
    hint: string | null;
  },
): PopupTranslationStatus {
  return {
    enabled: input.enabled,
    source: input.source,
    ...copy,
    ...NO_ACTION,
  };
}

/** The initial frame; the probe replaces it on the next microtask. */
export function checkingPopupTranslationStatus(
  source: TranslationSource,
): PopupTranslationStatus {
  return {
    enabled: true,
    source,
    status: 'checking',
    label: 'Đang kiểm tra',
    hint: 'Đang kiểm tra nguồn dịch…',
    action: null,
    progress: null,
  };
}

/**
 * Build the popup status row. Every branch here is either a real probe result
 * or a truthful "no video / not configured" state; none of them tells the
 * learner to open the side panel just to read the status.
 */
export function popupTranslationReadiness(
  input: PopupTranslationReadinessInput,
): PopupTranslationStatus {
  if (!input.enabled) {
    return status(input, { status: 'off', label: '', hint: null });
  }

  if (input.source === 'ai') {
    const ai = input.ai;
    if (ai === null || !ai.configured) {
      return status(input, {
        status: 'error',
        label: 'Thiếu API key',
        hint: `Chưa có API key ${ai?.providerLabel ?? 'AI'}. Thêm ở tab AI để dùng nguồn này.`,
      });
    }
    return status(input, {
      status: 'ready',
      label: 'AI',
      hint: `Gửi câu đang chọn tới ${ai.providerLabel}; câu trước làm ngữ cảnh.`,
    });
  }

  if (input.source === 'on-device') {
    switch (input.onDevice) {
      case 'available':
        return status(input, {
          status: 'ready',
          label: 'On-device',
          hint: 'Gói dịch Anh → Việt đã sẵn sàng; không gửi chữ ra ngoài.',
        });
      case 'downloadable':
        return status(input, {
          status: 'downloadable',
          label: 'Cần tải gói',
          hint: 'Cần tải gói dịch Anh → Việt; tải trong side panel → Dịch.',
        });
      case 'downloading':
        return status(input, {
          status: 'downloading',
          label: 'Đang tải gói',
          hint: 'Chrome đang tải gói dịch Anh → Việt.',
        });
      case 'unavailable':
        return status(input, {
          status: 'unavailable',
          label: 'Không khả dụng',
          hint: 'Máy chưa có gói dịch Anh → Việt. Chọn nguồn khác hoặc thử lại sau.',
        });
      case 'unsupported':
        return status(input, {
          status: 'unsupported',
          label: 'Không hỗ trợ',
          hint: 'Trình duyệt chưa hỗ trợ dịch on-device. Dùng Chrome 138+ hoặc Edge 148+.',
        });
      default:
        return status(input, {
          status: 'checking',
          label: 'Đang kiểm tra',
          hint: 'Đang kiểm tra gói dịch on-device…',
        });
    }
  }

  // YouTube and Tự động both need a watch page to resolve a source.
  if (input.player !== 'watch') {
    return status(input, {
      status: 'off',
      label: 'Chưa có video',
      hint:
        input.player === 'unknown'
          ? 'Không đọc được video đang mở. Mở một tab YouTube rồi thử lại.'
          : 'Mở một video YouTube để dùng bản dịch.',
    });
  }

  if (input.source === 'youtube') {
    return status(input, {
      status: 'ready',
      label: 'YouTube',
      hint: 'Video đang mở dùng phụ đề/bản dịch tiếng Việt của YouTube.',
    });
  }

  const aiStep =
    input.ai?.configured === true
      ? `AI${input.ai ? ` (${input.ai.providerLabel})` : ''}`
      : 'AI (chưa có key, bỏ qua)';
  const steps: string[] = [];
  if (input.preferVietnameseCaptions) {
    steps.push('Phụ đề VI có sẵn');
  }
  if (input.preferAiOverOnDevice) {
    steps.push(aiStep);
  }
  steps.push('YouTube tự dịch', 'on-device');

  return status(input, {
    status: 'ready',
    label: 'Tự động',
    hint: `${steps.join(' → ')}.`,
  });
}
