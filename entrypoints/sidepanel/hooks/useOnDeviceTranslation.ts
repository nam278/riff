/**
 * On-device EN→VI translation for the active riff (ticket #16).
 *
 * The Chrome global is bound through `readTranslatorPort`, so this hook stays
 * testable by construction and never touches the network. A monotonically
 * increasing request id discards results that arrive after the learner has
 * already moved to another riff or turned translation off.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  createTranslatorClient,
  readTranslatorPort,
  type OnDeviceTranslationStatus,
  type TranslatorClient,
} from '@/lib/translation';

type TranslationView = {
  status: OnDeviceTranslationStatus;
  translation: string | null;
  progress: number | null;
};

const OFF: TranslationView = {
  status: 'off',
  translation: null,
  progress: null,
};

export type OnDeviceTranslation = TranslationView & {
  retry: () => void;
  download: () => void;
};

function emptyOrNull(text: string | null): string | null {
  const trimmed = text?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

function boundClient(): TranslatorClient | null {
  const port = readTranslatorPort(globalThis);
  return port ? createTranslatorClient(port) : null;
}

export function useOnDeviceTranslation(
  text: string | null,
  enabled: boolean,
): OnDeviceTranslation {
  const clientRef = useRef<TranslatorClient | null | undefined>(undefined);
  if (clientRef.current === undefined) {
    clientRef.current = boundClient();
  }

  const [view, setView] = useState<TranslationView>(OFF);
  const [retryCount, setRetryCount] = useState(0);
  const requestRef = useRef(0);
  const cacheRef = useRef(new Map<string, string>());

  useEffect(() => {
    const request = ++requestRef.current;
    const currentText = emptyOrNull(text);

    if (!enabled || currentText === null) {
      setView(OFF);
      return;
    }

    const client = clientRef.current;
    if (!client) {
      setView({ status: 'unsupported', translation: null, progress: null });
      return;
    }

    const cached = cacheRef.current.get(currentText);
    if (cached !== undefined) {
      setView({ status: 'ready', translation: cached, progress: null });
      return;
    }

    setView({ status: 'checking', translation: null, progress: null });

    void (async () => {
      const availability = await client.availability();
      if (requestRef.current !== request) {
        return;
      }
      if (availability !== 'available') {
        setView({
          status: availability === 'unavailable' ? 'unavailable' : 'downloadable',
          translation: null,
          progress: null,
        });
        return;
      }

      try {
        const translation = await client.translate(currentText);
        if (requestRef.current !== request) {
          return;
        }
        cacheRef.current.set(currentText, translation);
        setView({ status: 'ready', translation, progress: null });
      } catch {
        if (requestRef.current !== request) {
          return;
        }
        setView({ status: 'error', translation: null, progress: null });
      }
    })();
  }, [enabled, text, retryCount]);

  const download = useCallback(() => {
    const currentText = emptyOrNull(text);
    if (!enabled || currentText === null) {
      return;
    }
    const client = clientRef.current;
    if (!client) {
      setView({ status: 'unsupported', translation: null, progress: null });
      return;
    }

    const request = ++requestRef.current;
    setView({ status: 'downloading', translation: null, progress: 0 });

    void (async () => {
      try {
        // Creating the translator inside the click task keeps user activation
        // when Chrome needs it to start the model download.
        await client.ensure((loaded) => {
          if (requestRef.current !== request) {
            return;
          }
          setView((previous) =>
            previous.status === 'downloading'
              ? {
                  ...previous,
                  progress: Math.min(1, Math.max(0, loaded)),
                }
              : previous,
          );
        });
        if (requestRef.current !== request) {
          return;
        }

        const translation = await client.translate(currentText);
        if (requestRef.current !== request) {
          return;
        }
        cacheRef.current.set(currentText, translation);
        setView({ status: 'ready', translation, progress: null });
      } catch {
        if (requestRef.current !== request) {
          return;
        }
        setView({ status: 'error', translation: null, progress: null });
      }
    })();
  }, [enabled, text]);

  const retry = useCallback(() => {
    setRetryCount((count) => count + 1);
  }, []);

  return { ...view, retry, download };
}
