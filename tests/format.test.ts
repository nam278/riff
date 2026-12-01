import { describe, expect, it } from 'vitest';

import { formatTime } from '../lib/format';

describe('formatTime', () => {
  it('formats whole seconds as m:ss', () => {
    expect(formatTime(9)).toBe('0:09');
    expect(formatTime(75)).toBe('1:15');
  });

  it('clamps negative and fractional input', () => {
    expect(formatTime(-3)).toBe('0:00');
    expect(formatTime(12.8)).toBe('0:12');
  });
});
