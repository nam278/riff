import { describe, expect, it } from 'vitest';

import {
  aiFailureCopy,
  aiModelPrice,
  effortLabel,
  usageMeterCopy,
  usageMeterLabel,
  usageResetCopy,
} from '@/features/ai/copy';
import type { AiFailureKind, AiModel } from '@/lib/ai';

const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);

function model(overrides: Partial<AiModel> = {}): AiModel {
  return {
    id: 'deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    providerId: 'opencode-go',
    efforts: ['low', 'high', 'max'],
    baseUrl: 'https://opencode.ai/inference/go/openai/v1',
    inputPrice: 0.15,
    outputPrice: 0.6,
    ...overrides,
  };
}

describe('AI settings copy', () => {
  it('maps every failure kind to actionable Vietnamese copy', () => {
    const kinds: AiFailureKind[] = [
      'not-configured',
      'unauthorized',
      'forbidden',
      'rate-limited',
      'no-model',
      'server',
      'network',
      'empty',
      'failed',
    ];

    for (const kind of kinds) {
      expect(aiFailureCopy(kind).length).toBeGreaterThan(10);
    }
    expect(aiFailureCopy('unauthorized')).toContain('API key');
    expect(aiFailureCopy('network')).toContain('mạng');
    expect(aiFailureCopy('not-configured')).toContain('Chưa có API key');
    expect(aiFailureCopy('network', 'OpenAI')).toContain('OpenAI');
    expect(aiFailureCopy('not-configured', 'OpenCode Go')).toContain(
      'OpenCode Go',
    );
  });

  it('formats catalog prices per million tokens', () => {
    expect(aiModelPrice(model())).toBe('vào $0.15 · ra $0.6 / 1M token');
    expect(aiModelPrice(model({ inputPrice: null }))).toBe(
      'ra $0.6 / 1M token',
    );
    expect(aiModelPrice(model({ inputPrice: null, outputPrice: null }))).toBe(
      'Chưa rõ giá',
    );
  });

  it('labels known efforts and leaves unknown levels untouched', () => {
    expect(effortLabel('none')).toBe('Tắt');
    expect(effortLabel('minimal')).toBe('Tối thiểu');
    expect(effortLabel('low')).toBe('Thấp');
    expect(effortLabel('high')).toBe('Cao');
    expect(effortLabel('max')).toBe('Tối đa');
    expect(effortLabel('turbo')).toBe('turbo');
  });

  it('labels the Go usage windows', () => {
    expect(usageMeterLabel('rolling')).toBe('5 giờ');
    expect(usageMeterLabel('weekly')).toBe('Tuần');
    expect(usageMeterLabel('monthly')).toBe('Tháng');
  });

  it('formats reset times relative to now', () => {
    const inMinutes = new Date(NOW + 30 * 60_000).toISOString();
    const inHours = new Date(NOW + 3 * 60 * 60_000).toISOString();
    const inDays = new Date(NOW + 2 * 24 * 60 * 60_000).toISOString();

    expect(usageResetCopy(inMinutes, NOW)).toBe('Đặt lại sau 30 phút');
    expect(usageResetCopy(inHours, NOW)).toBe('Đặt lại sau 3 giờ');
    expect(usageResetCopy(inDays, NOW)).toBe('Đặt lại sau 2 ngày');
    expect(usageResetCopy(new Date(NOW - 1).toISOString(), NOW)).toBe(
      'Sắp đặt lại',
    );
    expect(usageResetCopy('not-a-date', NOW)).toBeNull();
    expect(usageResetCopy(null, NOW)).toBeNull();
  });

  it('combines percent and reset for a meter', () => {
    expect(
      usageMeterCopy({
        status: 'ok',
        percent: 30,
        resetsAt: null,
      }),
    ).toBe('30%');
  });
});
