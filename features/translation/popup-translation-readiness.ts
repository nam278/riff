/**
 * Popup translation readiness (post-v1.22).
 *
 * The popup has no riff/video session, so it cannot mirror the side panel's
 * live riff status. Instead it reports the source `Tự động` resolves to for
 * the active video, or the explicit source's readiness: player presence,
 * YouTube caption track, AI key and on-device pack availability.
 *
 * The probe is read-only: it may fetch YouTube captions (the same track the
 * panel/page subtitle uses) but never sends text to an AI provider, starts a
 * model download, or requests a translation.
 *
 * Pure so Vitest covers every branch without Chrome, React or the Translator.
 */

import type { TranscriptFailureReason } from '@/lib/messages';
import {
  youtubeProvenanceHint,
  youtubeTranslationHint,
  type RiffTranslationStatus,
  type TranslationSource,
  type TranslatorAvailability,
} from '@/lib/translation';

/** What the active tab says about the current YouTube player. */
export type PopupPlayerState = 'watch' | 'none' | 'unknown';

/** What `FETCH_TRANSCRIPT` found for the video's Vietnamese captions. */
export type PopupYouTubeState =
  | { kind: 'native' }
  | { kind: 'tlang' }
  | { kind: 'failure'; reason: TranscriptFailureReason }
  | { kind: 'unknown' };

/** On-device probe result; `unsupported` means no Translator API at all. */
export type PopupOnDeviceState =
  | TranslatorAvailability
  | 'unsupported'
  | 'unknown';

export type PopupAiState = {
  configured: boolean;
  providerLabel: string;
  /** What the learner must fix when `configured` is false. */
  missing: 'key' | 'config' | null;
};

export type PopupTranslationReadinessInput = {
  enabled: boolean;
  source: TranslationSource;
  preferAiOverOnDevice: boolean;
  player: PopupPlayerState;
  /** `null` when the source does not need YouTube captions. */
  youtube: PopupYouTubeState | null;
  ai: PopupAiState | null;
  onDevice: PopupOnDeviceState | null;
};

/**
 * Failures that do not rule out an English track (the VI request or a
 * transient fetch failed), so AI/on-device may still translate. Every other
 * caption failure rules the track out; claiming a fallback source would be a
 * readiness lie.
 */
const YOUTUBE_FALLBACK_REASONS: ReadonlySet<TranscriptFailureReason> = new Set([
  'not-translatable',
  'empty-track',
  'parse-failed',
  'fetch-failed',
]);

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
      const missingConfig = ai?.missing === 'config';
      return status(input, {
        status: 'error',
        label: missingConfig ? 'Chưa cấu hình AI' : 'Thiếu API key',
        hint: missingConfig
          ? 'Nhập Base URL và Model ID ở tab AI để dùng nguồn này.'
          : `Chưa có API key ${ai?.providerLabel ?? 'AI'}. Thêm ở tab AI để dùng nguồn này.`,
      });
    }
    return status(input, {
      status: 'ready',
      label: 'AI',
      hint: `Gửi câu đang chọn tới ${ai.providerLabel}; câu trước làm ngữ cảnh.`,
    });
  }

  if (input.source === 'on-device') {
    return onDeviceStatus(input, input.onDevice);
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

  if (input.youtube === null) {
    return status(input, {
      status: 'checking',
      label: 'Đang kiểm tra',
      hint: 'Đang kiểm tra phụ đề YouTube…',
    });
  }

  if (input.source === 'youtube') {
    return youtubeStatus(input, input.youtube);
  }

  return autoStatus(input, input.youtube);
}

function youtubeStatus(
  input: PopupTranslationReadinessInput,
  youtube: PopupYouTubeState,
): PopupTranslationStatus {
  switch (youtube.kind) {
    case 'native':
      return status(input, {
        status: 'ready',
        label: 'YouTube',
        hint: youtubeProvenanceHint(false),
      });
    case 'tlang':
      return status(input, {
        status: 'ready',
        label: 'YouTube',
        hint: youtubeProvenanceHint(true),
      });
    case 'failure':
      return status(input, {
        status:
          youtube.reason === 'not-translatable' ? 'not-translatable' : 'error',
        label:
          youtube.reason === 'not-translatable'
            ? 'Không có bản dịch'
            : 'Lỗi dịch',
        hint: youtubeTranslationHint(youtube.reason),
      });
    default:
      return status(input, {
        status: 'off',
        label: 'Chưa kiểm tra được',
        hint: 'Không tải được phụ đề YouTube để kiểm tra. Mở video rồi thử lại.',
      });
  }
}

/**
 * `Tự động` resolves like the panel: native VI → AI (when preferred and
 * configured) → YouTube `tlang=vi` → on-device. The popup can only resolve at
 * video level, so a native track wins outright; a tlang track loses to AI from
 * the start instead of waiting for a per-sentence gap.
 */
function autoStatus(
  input: PopupTranslationReadinessInput,
  youtube: PopupYouTubeState,
): PopupTranslationStatus {
  if (youtube.kind === 'native') {
    return status(input, {
      status: 'ready',
      label: 'YouTube',
      hint: youtubeProvenanceHint(false),
    });
  }

  if (youtube.kind === 'tlang') {
    if (input.preferAiOverOnDevice && input.ai?.configured) {
      return status(input, {
        status: 'ready',
        label: 'AI',
        hint: 'AI sẽ dịch trước; YouTube tự dịch từ phụ đề tiếng Anh (tlang=vi) làm fallback.',
      });
    }
    return status(input, {
      status: 'ready',
      label: 'YouTube',
      hint: youtubeProvenanceHint(true),
    });
  }

  if (youtube.kind === 'failure') {
    if (!YOUTUBE_FALLBACK_REASONS.has(youtube.reason)) {
      const settling = youtube.reason === 'no-video';
      return status(input, {
        status: settling ? 'off' : 'error',
        label: settling ? 'Chưa rõ nguồn' : 'Không có nguồn dịch',
        hint: settling
          ? 'Không kiểm tra được phụ đề YouTube; mở video rồi thử lại.'
          : youtubeTranslationHint(youtube.reason),
      });
    }
    if (input.preferAiOverOnDevice && input.ai?.configured) {
      return status(input, {
        status: 'ready',
        label: 'AI',
        hint: `YouTube không có bản dịch phù hợp; AI sẽ dịch.`,
      });
    }
    return onDeviceFallback(input, youtube.reason);
  }

  return status(input, {
    status: 'off',
    label: 'Chưa rõ nguồn',
    hint: 'Không kiểm tra được phụ đề YouTube; mở video rồi thử lại.',
  });
}

function onDeviceFallback(
  input: PopupTranslationReadinessInput,
  reason: TranscriptFailureReason | null,
): PopupTranslationStatus {
  const youtubeHint =
    reason === null
      ? 'YouTube không có bản dịch phù hợp.'
      : youtubeTranslationHint(reason);

  switch (input.onDevice) {
    case 'available':
      return status(input, {
        status: 'ready',
        label: 'On-device',
        hint: `${youtubeHint} Đang dịch trên máy.`,
      });
    case 'downloadable':
      return status(input, {
        status: 'downloadable',
        label: 'Cần tải gói',
        hint: `${youtubeHint} Cần tải gói on-device trong side panel → Dịch.`,
      });
    case 'downloading':
      return status(input, {
        status: 'downloading',
        label: 'Đang tải gói',
        hint: `${youtubeHint} Chrome đang tải gói on-device.`,
      });
    case 'unsupported':
    case 'unavailable':
      return status(input, {
        status: 'error',
        label: 'Không có nguồn dịch',
        hint: `${youtubeHint} On-device cũng không khả dụng.`,
      });
    default:
      return status(input, {
        status: 'checking',
        label: 'Đang kiểm tra',
        hint: `${youtubeHint} Đang kiểm tra gói dịch on-device…`,
      });
  }
}

function onDeviceStatus(
  input: PopupTranslationReadinessInput,
  onDevice: PopupOnDeviceState | null,
): PopupTranslationStatus {
  switch (onDevice) {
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
