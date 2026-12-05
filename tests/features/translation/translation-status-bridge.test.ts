import { describe, expect, it } from 'vitest';

import {
  isSharedTranslationStatus,
  isTranslationStatusBridgeMessage,
} from '@/features/translation/translation-status-bridge';

const status = {
  enabled: true,
  source: 'auto',
  status: 'checking',
  label: 'Đang kiểm tra',
  hint: 'Đang kiểm tra nguồn dịch…',
  action: null,
  progress: null,
};

describe('translation status bridge guards', () => {
  it('accepts a complete panel status', () => {
    expect(isSharedTranslationStatus(status)).toBe(true);
    expect(
      isTranslationStatusBridgeMessage({ kind: 'status', status }),
    ).toBe(true);
  });

  it('rejects a status with an unknown source, action or progress', () => {
    expect(
      isSharedTranslationStatus({ ...status, source: 'machine' }),
    ).toBe(false);
    expect(
      isSharedTranslationStatus({ ...status, action: 'download-all' }),
    ).toBe(false);
    expect(
      isSharedTranslationStatus({ ...status, progress: Number.NaN }),
    ).toBe(false);
  });

  it('accepts only the known bridge messages', () => {
    expect(isTranslationStatusBridgeMessage({ kind: 'get' })).toBe(true);
    expect(isTranslationStatusBridgeMessage({ kind: 'download' })).toBe(true);
    expect(isTranslationStatusBridgeMessage({ kind: 'retry' })).toBe(true);
    expect(isTranslationStatusBridgeMessage({ kind: 'start' })).toBe(false);
    expect(isTranslationStatusBridgeMessage(null)).toBe(false);
  });
});
