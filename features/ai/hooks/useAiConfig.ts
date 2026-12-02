/**
 * AI request configuration shared by features (ticket #34).
 *
 * The model catalog is loaded only while an AI consumer is active. Requests
 * read the current provider/model/effort and API key from storage at call time,
 * so changing Settings does not require holding the key in React state or
 * keeping a stale config object. A missing catalog falls back to a manual
 * model with the provider's chat base URL.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  DEFAULT_AI_MODEL_ID,
  getAiProvider,
  listModels,
  manualAiModel,
  OPENCODE_GO_PROVIDER,
  type AiModel,
  type AiProvider,
} from '@/lib/ai';
import { getRiffStorage } from '@/lib/storage';

import { AI_REQUEST_TIMEOUT_MS } from '../constants';

export type AiRequestConfig = {
  provider: AiProvider;
  model: AiModel;
  effort: string;
  apiKey: string;
};

export type AiConfig = {
  /** Provider label for status copy; defaults to the first preset. */
  providerLabel: string;
  /** Read the current settings and key; null means no key is configured. */
  getRequestConfig: () => Promise<AiRequestConfig | null>;
};

export function useAiConfig({ enabled }: { enabled: boolean }): AiConfig {
  const modelsRef = useRef<AiModel[]>([]);
  const catalogRef = useRef<Promise<void> | null>(null);
  const [providerLabel, setProviderLabel] = useState(
    OPENCODE_GO_PROVIDER.label,
  );

  useEffect(() => {
    if (!enabled) {
      modelsRef.current = [];
      catalogRef.current = null;
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      AI_REQUEST_TIMEOUT_MS,
    );

    const load = (async () => {
      let provider = OPENCODE_GO_PROVIDER;
      try {
        const index = await getRiffStorage().getIndex();
        provider = getAiProvider(index.settings.aiProvider) ?? provider;
        if (!cancelled) {
          setProviderLabel(provider.label);
        }
      } catch {
        // Keep the default preset; the request path reads settings again.
      }

      try {
        const models = await listModels(provider, fetch, controller.signal);
        if (!cancelled) {
          modelsRef.current = models;
        }
      } catch {
        if (!cancelled) {
          modelsRef.current = [];
        }
      }
    })();

    catalogRef.current = load;
    void load.finally(() => {
      clearTimeout(timeout);
    });

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      controller.abort();
      catalogRef.current = null;
    };
  }, [enabled]);

  const getRequestConfig = useCallback(async (): Promise<AiRequestConfig | null> => {
    try {
      const storage = getRiffStorage();
      const index = await storage.getIndex();
      const provider =
        getAiProvider(index.settings.aiProvider) ?? OPENCODE_GO_PROVIDER;
      const apiKey = await storage.getAiKey(provider.id);
      if (apiKey === null) {
        return null;
      }

      // The catalog gives the model's real base URL and effort list. Wait for
      // it so the first request after enabling AI does not drop the effort.
      // Only wait when a request will actually be made.
      const catalog = catalogRef.current;
      if (catalog !== null) {
        await catalog;
      }

      const model =
        modelsRef.current.find(
          (candidate) => candidate.id === index.settings.aiModel,
        ) ??
        manualAiModel(provider, index.settings.aiModel) ??
        manualAiModel(provider, DEFAULT_AI_MODEL_ID);
      if (model === null) {
        return null;
      }

      return {
        provider,
        model,
        effort: model.efforts.includes(index.settings.aiEffort)
          ? index.settings.aiEffort
          : '',
        apiKey,
      };
    } catch {
      return null;
    }
  }, []);

  return useMemo(
    () => ({ getRequestConfig, providerLabel }),
    [getRequestConfig, providerLabel],
  );
}
