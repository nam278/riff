/**
 * Theme preference maths (design spec §3, §10). Pure so the panel can resolve
 * `system` without a DOM and tests need no matchMedia mock. `ThemeMode` stays
 * in `lib/storage.ts` because it is part of the persisted `Settings`.
 *
 * The `.dark` class on `<html>` is the single switch: Tailwind's `dark:`
 * variant and the CSS variables in `style.css` both key off it.
 */

import type { ThemeMode, ThemeStyle } from './storage';

export type ResolvedTheme = 'light' | 'dark';

export const THEME_ORDER = ['system', 'light', 'dark'] as const;
export const THEME_STYLE_ORDER = [
  'comic',
  'studio',
  'notebook',
  'editorial',
  'cassette',
] as const;

/**
 * localStorage mirror key. Must stay in sync with the string read by
 * `public/theme-init.js`, which paints the theme before this module loads.
 */
export const THEME_COOKIE_KEY = 'riff-theme';

/** Visual-skin mirror read by `public/theme-init.js` before first paint. */
export const THEME_STYLE_COOKIE_KEY = 'riff-theme-style';

/** Resolve `system` against the OS preference; explicit modes pass through. */
export function resolveTheme(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === 'system') {
    return prefersDark ? 'dark' : 'light';
  }
  return mode;
}

/** Cycle system → light → dark → system for the header button. */
export function nextTheme(mode: ThemeMode): ThemeMode {
  const index = THEME_ORDER.indexOf(mode);
  return THEME_ORDER[(index + 1) % THEME_ORDER.length] ?? 'system';
}

export function themeLabel(mode: ThemeMode): string {
  switch (mode) {
    case 'light':
      return 'Sáng';
    case 'dark':
      return 'Tối';
    default:
      return 'Hệ thống';
  }
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function themeStyleLabel(style: ThemeStyle): string {
  switch (style) {
    case 'studio':
      return 'Phòng thu';
    case 'notebook':
      return 'Sổ tay';
    case 'editorial':
      return 'Tạp chí';
    case 'cassette':
      return 'Băng từ';
    default:
      return 'Comic';
  }
}

export function isThemeStyle(value: unknown): value is ThemeStyle {
  return (
    value === 'comic' ||
    value === 'studio' ||
    value === 'notebook' ||
    value === 'editorial' ||
    value === 'cassette'
  );
}
