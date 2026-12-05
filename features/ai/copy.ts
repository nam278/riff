/**
 * Vietnamese copy and formatting for the shared AI settings section.
 * Pure helpers so Vitest can pin the copy without rendering React.
 */

import type {
  AiFailureKind,
  AiModel,
  AiUsageMeter,
  ManualEndpointError,
} from '@/lib/ai';

export type ManualEndpointSaveError =
  | ManualEndpointError
  | 'permission'
  | 'failed';

export function aiFailureCopy(
  kind: AiFailureKind,
  providerLabel: string = 'AI',
): string {
  switch (kind) {
    case 'not-configured':
      return `Chưa có API key. Dán key ${providerLabel} rồi lưu.`;
    case 'unauthorized':
      return 'API key không hợp lệ hoặc đã bị thu hồi. Kiểm tra lại key.';
    case 'forbidden':
      return `Key không có quyền dùng model này, hoặc tài khoản ${providerLabel} chưa bật model.`;
    case 'rate-limited':
      return `Đã chạm giới hạn tạm thời của ${providerLabel}. Thử lại sau ít phút.`;
    case 'no-model':
      return 'Không tìm thấy model này. Chọn model khác hoặc nhập ID thủ công.';
    case 'server':
      return `Máy chủ ${providerLabel} đang lỗi. Thử lại sau.`;
    case 'network':
      return `Không kết nối được tới ${providerLabel}. Kiểm tra mạng rồi thử lại.`;
    case 'empty':
      return `${providerLabel} trả về nội dung rỗng. Thử lại.`;
    case 'failed':
      return `Không gọi được ${providerLabel}. Thử lại.`;
  }
}

export function effortLabel(effort: string): string {
  switch (effort) {
    case 'none':
      return 'Tắt';
    case 'minimal':
      return 'Tối thiểu';
    case 'low':
      return 'Thấp';
    case 'medium':
      return 'Vừa';
    case 'high':
      return 'Cao';
    case 'max':
      return 'Tối đa';
    default:
      return effort;
  }
}

/** USD per 1M tokens, matching the provider catalog. */
export function aiModelPrice(model: AiModel): string {
  const parts: string[] = [];
  if (model.inputPrice !== null) {
    parts.push(`vào $${model.inputPrice}`);
  }
  if (model.outputPrice !== null) {
    parts.push(`ra $${model.outputPrice}`);
  }
  if (parts.length === 0) {
    return 'Chưa rõ giá';
  }
  return `${parts.join(' · ')} / 1M token`;
}

export function usageMeterLabel(
  meter: 'rolling' | 'weekly' | 'monthly',
): string {
  switch (meter) {
    case 'rolling':
      return '5 giờ';
    case 'weekly':
      return 'Tuần';
    case 'monthly':
      return 'Tháng';
  }
}

/** Relative reset time; invalid timestamps are simply omitted. */
export function usageResetCopy(
  resetsAt: string | null,
  now: number = Date.now(),
): string | null {
  if (resetsAt === null) {
    return null;
  }
  const resetAt = Date.parse(resetsAt);
  if (!Number.isFinite(resetAt)) {
    return null;
  }
  const remainingMs = resetAt - now;
  if (remainingMs <= 0) {
    return 'Sắp đặt lại';
  }
  const minutes = Math.ceil(remainingMs / 60_000);
  if (minutes < 60) {
    return `Đặt lại sau ${minutes} phút`;
  }
  const hours = Math.ceil(minutes / 60);
  if (hours < 24) {
    return `Đặt lại sau ${hours} giờ`;
  }
  const days = Math.ceil(hours / 24);
  return `Đặt lại sau ${days} ngày`;
}

export function usageMeterCopy(meter: AiUsageMeter): string {
  const reset = usageResetCopy(meter.resetsAt);
  const used = `${meter.percent}%`;
  return reset === null ? used : `${used} · ${reset}`;
}

/** Actionable copy for a rejected manual endpoint or origin permission. */
export function manualEndpointErrorCopy(
  error: ManualEndpointSaveError | null,
): string | null {
  switch (error) {
    case 'empty':
      return 'Nhập Base URL của endpoint OpenAI-compatible.';
    case 'invalid':
      return 'URL không hợp lệ. Ví dụ: https://api.example.com/v1';
    case 'insecure':
      return 'Dùng HTTPS; HTTP chỉ được với localhost hoặc 127.0.0.1.';
    case 'credentials':
      return 'Bỏ username/password khỏi URL; dùng ô API key bên dưới.';
    case 'query':
      return 'Bỏ query string/hash khỏi Base URL.';
    case 'permission':
      return 'Chưa được cấp quyền tới origin này — endpoint chưa được lưu.';
    case 'failed':
      return 'Không lưu được endpoint. Thử lại.';
    default:
      return null;
  }
}
