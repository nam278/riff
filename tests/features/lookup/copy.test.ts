import { describe, expect, it } from 'vitest';

import {
  lookupGlossFallbackCopy,
  lookupGlossHintCopy,
  lookupGlossSourceLabel,
} from '@/features/lookup/copy';

describe('lookup gloss copy', () => {
  it('names every gloss source, including none', () => {
    expect(lookupGlossSourceLabel('ai')).toBe('AI');
    expect(lookupGlossSourceLabel('on-device')).toBe('On-device');
    expect(lookupGlossSourceLabel('none')).toBe('không có');
  });

  it('explains how to enable a missing gloss', () => {
    expect(lookupGlossHintCopy('on-device-unavailable')).toContain(
      'Cài đặt → Dịch',
    );
    expect(lookupGlossHintCopy('ai-missing-key')).toContain('API key');
  });

  it('only shows fallback copy when AI was actually skipped', () => {
    expect(lookupGlossFallbackCopy('ai-missing-key')).toContain(
      'on-device',
    );
    expect(lookupGlossFallbackCopy('on-device-failed')).toBeNull();
  });
});
