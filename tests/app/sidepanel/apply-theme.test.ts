import { describe, expect, it } from 'vitest';

import { applyDomTheme } from '@/app/sidepanel/apply-theme';
import {
  THEME_ORDER,
  THEME_STYLE_ORDER,
  isThemeMode,
  isThemeStyle,
  nextTheme,
  resolveTheme,
  themeLabel,
  themeStyleLabel,
} from '@/lib/theme';

type FakeRoot = NonNullable<Parameters<typeof applyDomTheme>[2]>;

function themeRoot(): { root: FakeRoot; classes: Set<string> } {
  const classes = new Set<string>();
  const root = {
    classList: {
      toggle(token: string, force?: boolean) {
        if (force) {
          classes.add(token);
        } else {
          classes.delete(token);
        }
      },
    },
    dataset: {} as Record<string, string | undefined>,
    style: {} as { colorScheme?: string },
  };
  return { root, classes };
}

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

  it('guards the visual skins and labels them', () => {
    expect(THEME_STYLE_ORDER).toEqual([
      'comic',
      'studio',
      'notebook',
      'editorial',
      'cassette',
    ]);
    expect(isThemeStyle('comic')).toBe(true);
    expect(isThemeStyle('studio')).toBe(true);
    expect(isThemeStyle('notebook')).toBe(true);
    expect(isThemeStyle('editorial')).toBe(true);
    expect(isThemeStyle('cassette')).toBe(true);
    expect(isThemeStyle('minimal')).toBe(false);
    expect(isThemeStyle('sepia')).toBe(false);
    expect(themeStyleLabel('comic')).toBe('Comic');
    expect(themeStyleLabel('studio')).toBe('Phòng thu');
    expect(themeStyleLabel('notebook')).toBe('Sổ tay');
    expect(themeStyleLabel('editorial')).toBe('Tạp chí');
    expect(themeStyleLabel('cassette')).toBe('Băng từ');
  });
});

describe('applyDomTheme', () => {
  it('applies light, dark, and system to the html element', () => {
    const light = themeRoot();
    applyDomTheme('light', true, light.root, 'cassette');
    expect(light.classes.has('dark')).toBe(false);
    expect(light.root.dataset.theme).toBe('light');
    expect(light.root.dataset.themeStyle).toBe('cassette');
    expect(light.root.style.colorScheme).toBe('light');

    const dark = themeRoot();
    applyDomTheme('dark', false, dark.root);
    expect(dark.classes.has('dark')).toBe(true);
    expect(dark.root.dataset.theme).toBe('dark');
    expect(dark.root.style.colorScheme).toBe('dark');

    const systemDark = themeRoot();
    applyDomTheme('system', true, systemDark.root);
    expect(systemDark.classes.has('dark')).toBe(true);
    expect(systemDark.root.dataset.theme).toBe('system');
    expect(systemDark.root.style.colorScheme).toBe('dark');

    const systemLight = themeRoot();
    applyDomTheme('system', false, systemLight.root);
    expect(systemLight.classes.has('dark')).toBe(false);
    expect(systemLight.root.dataset.theme).toBe('system');
    expect(systemLight.root.style.colorScheme).toBe('light');
  });

  it('removes a stale dark class when switching to light', () => {
    const state = themeRoot();
    applyDomTheme('dark', false, state.root);
    applyDomTheme('light', false, state.root);
    expect(state.classes.has('dark')).toBe(false);
  });
});
