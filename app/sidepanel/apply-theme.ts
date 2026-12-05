/**
 * DOM side of the theme setting; kept out of the pure `lib/theme.ts` helpers.
 *
 * `public/theme-init.js` performs the same work before first paint; this
 * module stays as the runtime fallback and for OS-preference changes.
 */

import type { ThemeMode, ThemeStyle } from '../../lib/storage';
import {
  THEME_COOKIE_KEY,
  THEME_STYLE_COOKIE_KEY,
  isThemeMode,
  isThemeStyle,
  resolveTheme,
} from '../../lib/theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** The subset of `<html>` the theme needs, injectable for DOM-free tests. */
export type ThemeRootLike = {
  classList: { toggle(token: string, force?: boolean): void };
  dataset: Record<string, string | undefined>;
  style: { colorScheme?: string };
};

export function readCachedTheme(): ThemeMode {
  try {
    const value = window.localStorage.getItem(THEME_COOKIE_KEY);
    return isThemeMode(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

export function cacheTheme(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_COOKIE_KEY, mode);
  } catch {
    // Private mode / blocked storage: the in-memory mode still works.
  }
}

export function readCachedThemeStyle(): ThemeStyle {
  try {
    const value = window.localStorage.getItem(THEME_STYLE_COOKIE_KEY);
    if (value === 'minimal') {
      return 'studio';
    }
    return isThemeStyle(value) ? value : 'comic';
  } catch {
    return 'comic';
  }
}

export function cacheThemeStyle(style: ThemeStyle): void {
  try {
    window.localStorage.setItem(THEME_STYLE_COOKIE_KEY, style);
  } catch {
    // Private mode / blocked storage: the in-memory style still works.
  }
}

export function applyDomTheme(
  mode: ThemeMode,
  prefersDark: boolean,
  root: ThemeRootLike = document.documentElement,
  style: ThemeStyle = 'comic',
): void {
  const resolved = resolveTheme(mode, prefersDark);
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.theme = mode;
  root.dataset.themeStyle = style;
  root.style.colorScheme = resolved;
}

/** Apply the cached mode/style before React renders to avoid a flash. */
export function applyInitialTheme(): void {
  const media = window.matchMedia(DARK_QUERY);
  applyDomTheme(
    readCachedTheme(),
    media.matches,
    document.documentElement,
    readCachedThemeStyle(),
  );
}
