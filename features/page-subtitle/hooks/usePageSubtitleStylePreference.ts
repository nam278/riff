/**
 * Settings → Phụ đề style (v1.17, issue #60).
 *
 * The dialog preview must update on every slider tick, but persistence should
 * not write on every tick: keep the full style locally, debounce the storage
 * write (~150 ms), and flush when Settings closes, the panel hides or unmounts.
 * The mount-time index read follows the same click-wins rule as the other
 * preferences so a slow read cannot erase a change made in the dialog.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  createDefaultPageSubtitleStyle,
  type PageSubtitleStyle,
} from '@/lib/page-subtitle-style';
import { getRiffStorage } from '@/lib/storage';

/** Slider ticks arrive fast; one write per quiet period is plenty. */
const PAGE_SUBTITLE_STYLE_WRITE_DELAY_MS = 150;

export function usePageSubtitleStylePreference(open: boolean): {
  style: PageSubtitleStyle;
  setStyle: (style: PageSubtitleStyle) => void;
} {
  const [style, setStyleState] = useState<PageSubtitleStyle>(
    createDefaultPageSubtitleStyle,
  );
  /** A user change wins over the slower mount-time index read. */
  const pickedRef = useRef(false);
  /** The newest style not yet written; null when storage is up to date. */
  const pendingRef = useRef<PageSubtitleStyle | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (pending === null) {
      return;
    }
    pendingRef.current = null;

    void (async () => {
      try {
        await getRiffStorage().updateSettings({
          pageSubtitleStyle: pending,
        });
      } catch {
        // The in-memory style still drives the preview for this session.
      }
    })();
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const index = await getRiffStorage().getIndex();
        if (cancelled || pickedRef.current) {
          return;
        }
        setStyleState(index.settings.pageSubtitleStyle);
      } catch {
        // Storage unavailable: keep the defaults for this panel session.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Settings close is a natural save point; leaving the panel flushes too.
  const wasOpenRef = useRef(open);
  useEffect(() => {
    if (wasOpenRef.current && !open) {
      flush();
    }
    wasOpenRef.current = open;
  }, [flush, open]);

  // Chrome can tear down the side-panel document without React cleanup, so
  // mirror the AI cache pattern: flush on pagehide and when the panel hides.
  // `flush` is idempotent (pendingRef null), so a later unmount write is a no-op.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      }
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flush]);

  // Unmount (panel closed) writes any style that is still debouncing.
  useEffect(() => flush, [flush]);

  const setStyle = useCallback(
    (next: PageSubtitleStyle) => {
      pickedRef.current = true;
      setStyleState(next);
      pendingRef.current = next;

      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        flush();
      }, PAGE_SUBTITLE_STYLE_WRITE_DELAY_MS);
    },
    [flush],
  );

  return { style, setStyle };
}
