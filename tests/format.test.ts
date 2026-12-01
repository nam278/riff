import { describe, expect, it } from 'vitest';

import { formatTime } from '../lib/format';

describe('formatTime', () => {
  it('formats whole seconds as m:ss', () => {
    expect(formatTime(9)).toBe('0:09');
    expect(formatTime(60)).toBe('1:00');
    expect(formatTime(75)).toBe('1:15');
    expect(formatTime(3600)).toBe('60:00');
  });

  it('clamps negative, fractional, and non-finite input', () => {
    expect(formatTime(-3)).toBe('0:00');
    expect(formatTime(12.8)).toBe('0:12');
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe('0:00');
  });
});
