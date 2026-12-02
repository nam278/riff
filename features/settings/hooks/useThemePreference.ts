/**
 * Theme preference (design spec §3, §10): persisted in `Index.settings`, with
 * a localStorage mirror so the next panel open paints the right theme before
 * the async storage read finishes.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  getRiffStorage,
  type ThemeMode,
  type ThemeStyle,
} from '@/lib/storage';
import { resolveTheme, type ResolvedTheme } from '@/lib/theme';

import {
  applyDomTheme,
  cacheTheme,
  cacheThemeStyle,
  readCachedTheme,
  readCachedThemeStyle,
} from '@/app/sidepanel/apply-theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

export function useThemePreference(): {
  theme: ThemeMode;
  style: ThemeStyle;
  resolved: ResolvedTheme;
  setTheme: (mode: ThemeMode) => void;
  setStyle: (style: ThemeStyle) => void;
} {
  const [theme, setThemeState] = useState<ThemeMode>(readCachedTheme);
  const [style, setStyleState] = useState<ThemeStyle>(readCachedThemeStyle);
  const [resolved, setResolved] = useState<ResolvedTheme>(() =>
    resolveTheme(readCachedTheme(), window.matchMedia(DARK_QUERY).matches),
  );
  /** A user click wins over the slower mount-time index read. */
  const userPickedRef = useRef(false);

  // Reconcile with the durable setting once the index is available.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const index = await getRiffStorage().getIndex();
        if (cancelled || userPickedRef.current) {
          return;
        }
        setThemeState(index.settings.theme);
        setStyleState(index.settings.themeStyle);
        cacheTheme(index.settings.theme);
        cacheThemeStyle(index.settings.themeStyle);
      } catch {
        // Storage unavailable: keep the cached/default mode.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Apply now and follow OS changes while the mode is `system`.
  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    const sync = () => {
      applyDomTheme(theme, media.matches, document.documentElement, style);
      setResolved(resolveTheme(theme, media.matches));
    };

    sync();
    media.addEventListener('change', sync);
    return () => {
      media.removeEventListener('change', sync);
    };
  }, [style, theme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    userPickedRef.current = true;
    setThemeState(mode);
    cacheTheme(mode);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({ theme: mode });
      } catch {
        // The localStorage mirror still keeps the choice for this origin.
      }
    })();
  }, []);

  const setStyle = useCallback((next: ThemeStyle) => {
    userPickedRef.current = true;
    setStyleState(next);
    cacheThemeStyle(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({ themeStyle: next });
      } catch {
        // The localStorage mirror still keeps the choice for this origin.
      }
    })();
  }, []);

  return { theme, style, resolved, setTheme, setStyle };
}
