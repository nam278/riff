/**
 * Progress write scheduling (design spec §9).
 *
 * `progress:<videoId>` is debounced 500ms and flushed on `pagehide` or when the
 * document becomes hidden. Clicking a riff and saving a mark flush immediately
 * from `useRiffSession`, so a navigation never drops the selection.
 */

import { useEffect } from 'react';

import { persistProgressNow } from '@/app/sidepanel/progress';
import { useRiffStore } from '@/app/sidepanel/store';

export function useProgressPersistence(): void {
  const progress = useRiffStore((state) => state.progress);
  const videoId = useRiffStore((state) => state.videoId);
  const progressReady = useRiffStore((state) => state.progressReady);

  useEffect(() => {
    if (!progressReady || videoId === null) {
      return;
    }

    const timer = window.setTimeout(() => {
      void persistProgressNow();
    }, 500);

    return () => window.clearTimeout(timer);
  }, [progress, videoId, progressReady]);

  useEffect(() => {
    const flush = () => {
      void persistProgressNow();
    };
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
  }, []);
}
