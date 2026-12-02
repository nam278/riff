/**
 * DOM side of the theme setting; kept out of the pure `lib/theme.ts` helpers.
 *
 * `public/theme-init.js` performs the same work before first paint; this
 * module stays as the runtime fallback and for OS-preference changes.
 */

import type { ThemeMode } from '../../lib/storage';
import { THEME_COOKIE_KEY, isThemeMode, resolveTheme } from '../../lib/theme';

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

export function applyDomTheme(
  mode: ThemeMode,
  prefersDark: boolean,
  root: ThemeRootLike = document.documentElement,
): void {
  const resolved = resolveTheme(mode, prefersDark);
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.theme = mode;
  root.style.colorScheme = resolved;
}

/** Apply the cached mode before React renders to avoid a light flash. */
export function applyInitialTheme(): void {
  const media = window.matchMedia(DARK_QUERY);
  applyDomTheme(readCachedTheme(), media.matches);
}
