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
  createAiSessionId,
  DEFAULT_AI_MODEL_ID,
  getAiProvider,
  listModels,
  manualAiModel,
  OPENCODE_GO_PROVIDER,
  type AiModel,
  type AiProvider,
} from '@/lib/ai';
import { getRiffStorage, INDEX_KEY } from '@/lib/storage';

import { AI_REQUEST_TIMEOUT_MS } from '../constants';

export type AiRequestConfig = {
  provider: AiProvider;
  model: AiModel;
  effort: string;
  apiKey: string;
};

export type AiConfig = {
  /** Opaque per-panel routing id shared by every AI request. */
  sessionId: string;
  /** Provider label for status copy; defaults to the first preset. */
  providerLabel: string;
  /** Changes when provider/model/effort or an API key changes. */
  revision: number;
  /** Read the current settings and key; null means no key is configured. */
  getRequestConfig: () => Promise<AiRequestConfig | null>;
};

function settingsSignature(value: unknown): string | null {
  if (value === null || typeof value !== 'object') {
    return null;
  }
  const settings = (value as {
    settings?: {
      aiProvider?: unknown;
      aiModel?: unknown;
      aiEffort?: unknown;
    };
  }).settings;
  if (settings === undefined) {
    return null;
  }
  return [
    String(settings.aiProvider),
    String(settings.aiModel),
    String(settings.aiEffort),
  ].join('|');
}

export function useAiConfig({ enabled }: { enabled: boolean }): AiConfig {
  const modelsRef = useRef<AiModel[]>([]);
  const catalogRef = useRef<Promise<void> | null>(null);
  const [sessionId] = useState(createAiSessionId);
  const [providerLabel, setProviderLabel] = useState(
    OPENCODE_GO_PROVIDER.label,
  );
  const [revision, setRevision] = useState(0);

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
  }, [enabled, revision]);

  useEffect(() => {
    if (
      typeof chrome === 'undefined' ||
      chrome.storage?.onChanged === undefined
    ) {
      return;
    }

    let lastSignature: string | null = null;
    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') {
        return;
      }
      const keyChanged = Object.keys(changes).some((key) =>
        key.startsWith('ai:key:'),
      );
      if (keyChanged) {
        // Fixing/replacing the key must clear a fatal row queue even when
        // provider/model/effort stay the same.
        setRevision((value) => value + 1);
        return;
      }
      const change = changes[INDEX_KEY];
      if (change === undefined) {
        return;
      }
      const next = settingsSignature(change.newValue);
      if (next === null) {
        return;
      }
      if (lastSignature === null || next !== lastSignature) {
        lastSignature = next;
        setRevision((value) => value + 1);
      }
    };

    chrome.storage.onChanged.addListener(listener);
    void getRiffStorage()
      .getIndex()
      .then((index) => {
        if (lastSignature === null) {
          lastSignature = [
            index.settings.aiProvider,
            index.settings.aiModel,
            index.settings.aiEffort,
          ].join('|');
        }
      })
      .catch(() => {
        // The next storage change seeds the signature instead.
      });

    return () => {
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);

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
    () => ({ sessionId, getRequestConfig, providerLabel, revision }),
    [getRequestConfig, providerLabel, revision, sessionId],
  );
}
