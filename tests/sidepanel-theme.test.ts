import { describe, expect, it } from 'vitest';

import {
  THEME_ORDER,
  isThemeMode,
  nextTheme,
  resolveTheme,
  themeLabel,
} from '../entrypoints/sidepanel/theme';

describe('resolveTheme', () => {
  it('follows the OS preference for system', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('keeps an explicit mode regardless of the OS preference', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});

describe('nextTheme', () => {
  it('cycles system → light → dark → system', () => {
    expect(THEME_ORDER).toEqual(['system', 'light', 'dark']);
    expect(nextTheme('system')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
  });
});

describe('theme guards and labels', () => {
  it('accepts only known modes', () => {
    expect(isThemeMode('light')).toBe(true);
    expect(isThemeMode('dark')).toBe(true);
    expect(isThemeMode('system')).toBe(true);
    expect(isThemeMode('sepia')).toBe(false);
    expect(isThemeMode(null)).toBe(false);
  });

  it('uses Vietnamese labels', () => {
    expect(themeLabel('light')).toBe('Sáng');
    expect(themeLabel('dark')).toBe('Tối');
    expect(themeLabel('system')).toBe('Hệ thống');
  });
});
