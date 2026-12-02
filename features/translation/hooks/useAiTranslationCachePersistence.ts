/**
 * Flush the debounced AI translation cache when the panel goes away or the
 * side panel is hidden. Mount once from the panel shell.
 */

import { useEffect } from 'react';

import { flushAiTranslationWrites } from '../ai-translation-cache';

export function useAiTranslationCachePersistence(): void {
  useEffect(() => {
    const flush = () => {
      void flushAiTranslationWrites();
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
      flush();
    };
  }, []);
}
