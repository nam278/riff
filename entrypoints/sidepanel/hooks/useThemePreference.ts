/**
 * Theme preference (design spec §3, §10): persisted in `Index.settings`, with
 * a localStorage mirror so the next panel open paints the right theme before
 * the async storage read finishes.
 */

import { useCallback, useEffect, useState } from 'react';

import { getRiffStorage, type ThemeMode } from '@/lib/storage';

import { applyDomTheme, cacheTheme, readCachedTheme } from '../apply-theme';
import { resolveTheme, type ResolvedTheme } from '../theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

export function useThemePreference(): {
  theme: ThemeMode;
  resolved: ResolvedTheme;
  setTheme: (mode: ThemeMode) => void;
} {
  const [theme, setThemeState] = useState<ThemeMode>(readCachedTheme);
  const [resolved, setResolved] = useState<ResolvedTheme>(() =>
    resolveTheme(readCachedTheme(), window.matchMedia(DARK_QUERY).matches),
  );

  // Reconcile with the durable setting once the index is available.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const index = await getRiffStorage().getIndex();
        if (cancelled) {
          return;
        }
        setThemeState(index.settings.theme);
        cacheTheme(index.settings.theme);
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
      applyDomTheme(theme, media.matches);
      setResolved(resolveTheme(theme, media.matches));
    };

    sync();
    media.addEventListener('change', sync);
    return () => {
      media.removeEventListener('change', sync);
    };
  }, [theme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    cacheTheme(mode);

    void (async () => {
      try {
        const storage = getRiffStorage();
        const index = await storage.getIndex();
        if (index.settings.theme === mode) {
          return;
        }
        await storage.saveIndex({
          ...index,
          settings: { ...index.settings, theme: mode },
        });
      } catch {
        // The localStorage mirror still keeps the choice for this origin.
      }
    })();
  }, []);

  return { theme, resolved, setTheme };
}
