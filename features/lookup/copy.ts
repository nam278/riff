/** Vietnamese copy for the lookup card's gloss source and fallback hints. */

import type { LookupGlossHint, LookupGlossSource } from '@/lib/lookup';

export function lookupGlossSourceLabel(source: LookupGlossSource): string {
  switch (source) {
    case 'ai':
      return 'AI';
    case 'on-device':
      return 'On-device';
    default:
      return 'không có';
  }
}

/** Shown when the lookup finished with definitions but no Vietnamese gloss. */
export function lookupGlossHintCopy(
  hint: LookupGlossHint | null,
): string {
  switch (hint) {
    case 'ai-missing-key':
      return 'AI chưa sẵn sàng: kiểm tra API key, Base URL và Model ID trong Cài đặt → AI, hoặc tải gói on-device trong Cài đặt → Dịch.';
    case 'ai-failed':
      return 'AI không dịch được. Kiểm tra Cài đặt → AI, hoặc dùng on-device.';
    case 'on-device-unavailable':
      return 'Máy chưa có gói dịch Anh → Việt. Tải trong Cài đặt → Dịch, hoặc bật AI.';
    case 'on-device-failed':
      return 'Không dịch được trên máy. Thử lại, hoặc bật AI trong Cài đặt → Dịch.';
    default:
      return 'Không có nghĩa tiếng Việt cho lựa chọn này.';
  }
}

/** Shown beside a translation that came from the fallback after AI failed. */
export function lookupGlossFallbackCopy(
  hint: LookupGlossHint | null,
): string | null {
  if (hint === 'ai-missing-key') {
    return 'AI chưa sẵn sàng — đang dùng bản dịch on-device.';
  }
  if (hint === 'ai-failed') {
    return 'AI không dịch được — đang dùng bản dịch on-device.';
  }
  return null;
}
