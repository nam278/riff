import { useCallback, useEffect, useRef, useState } from 'react';

import {
  isSharedTranslationStatus,
  isTranslationStatusBridgeMessage,
  TRANSLATION_STATUS_PORT,
  type SharedTranslationStatus,
  type TranslationStatusBridgeMessage,
} from '../translation-status-bridge';

export type PublishTranslationStatus = SharedTranslationStatus & {
  download: () => void;
  retry: () => void;
};

function statusOf(input: PublishTranslationStatus): SharedTranslationStatus {
  return {
    enabled: input.enabled,
    source: input.source,
    status: input.status,
    label: input.label,
    hint: input.hint,
    action: input.action,
    progress: input.progress,
  };
}

/**
 * Side panel side of the live status mirror. The popup only mirrors what the
 * open panel already shows; nothing is persisted and no translation starts
 * here. The port dies with the panel, so a closed panel never leaves stale
 * status behind.
 */
export function usePublishTranslationStatus(
  input: PublishTranslationStatus,
): void {
  const latest = useRef(input);
  latest.current = input;
  const ports = useRef(new Set<chrome.runtime.Port>());

  useEffect(() => {
    const send = (port: chrome.runtime.Port) => {
      try {
        port.postMessage({
          kind: 'status',
          status: statusOf(latest.current),
        } satisfies TranslationStatusBridgeMessage);
      } catch {
        ports.current.delete(port);
      }
    };

    const onConnect = (port: chrome.runtime.Port) => {
      if (port.name !== TRANSLATION_STATUS_PORT) {
        return;
      }
      ports.current.add(port);

      const onMessage = (message: unknown) => {
        if (!isTranslationStatusBridgeMessage(message)) {
          return;
        }
        if (message.kind === 'get') {
          send(port);
        } else if (message.kind === 'download') {
          latest.current.download();
        } else if (message.kind === 'retry') {
          latest.current.retry();
        }
      };

      port.onMessage.addListener(onMessage);
      port.onDisconnect.addListener(() => {
        ports.current.delete(port);
      });
      send(port);
    };

    chrome.runtime.onConnect.addListener(onConnect);
    return () => {
      chrome.runtime.onConnect.removeListener(onConnect);
      ports.current.clear();
    };
  }, []);

  useEffect(() => {
    const status = statusOf(input);
    for (const port of ports.current) {
      try {
        port.postMessage({
          kind: 'status',
          status,
        } satisfies TranslationStatusBridgeMessage);
      } catch {
        ports.current.delete(port);
      }
    }
  }, [
    input.action,
    input.enabled,
    input.hint,
    input.label,
    input.progress,
    input.source,
    input.status,
  ]);
}

export type SharedTranslationStatusHandle = {
  status: SharedTranslationStatus | null;
  download: () => void;
  retry: () => void;
};

/**
 * Popup side of the live status mirror. `status` is null when no side panel
 * is open; callers then fall back to the neutral settings-only view instead
 * of inventing a video state.
 */
export function useSharedTranslationStatus(): SharedTranslationStatusHandle {
  const [status, setStatus] = useState<SharedTranslationStatus | null>(null);
  const portRef = useRef<chrome.runtime.Port | null>(null);

  useEffect(() => {
    let port: chrome.runtime.Port;
    try {
      port = chrome.runtime.connect({ name: TRANSLATION_STATUS_PORT });
    } catch {
      return;
    }
    portRef.current = port;

    const onMessage = (message: unknown) => {
      if (
        isTranslationStatusBridgeMessage(message) &&
        message.kind === 'status' &&
        isSharedTranslationStatus(message.status)
      ) {
        setStatus(message.status);
      }
    };
    const onDisconnect = () => {
      // Reading lastError suppresses Chrome's unchecked-error warning when
      // no side panel is open to receive the port.
      void chrome.runtime.lastError;
      setStatus(null);
      portRef.current = null;
    };

    port.onMessage.addListener(onMessage);
    port.onDisconnect.addListener(onDisconnect);
    try {
      port.postMessage({
        kind: 'get',
      } satisfies TranslationStatusBridgeMessage);
    } catch {
      // The disconnect handler will fall back to the neutral view.
    }

    return () => {
      port.onMessage.removeListener(onMessage);
      port.onDisconnect.removeListener(onDisconnect);
      port.disconnect();
      portRef.current = null;
    };
  }, []);

  const download = useCallback(() => {
    try {
      portRef.current?.postMessage({
        kind: 'download',
      } satisfies TranslationStatusBridgeMessage);
    } catch {
      // The panel closed; the next status update will clear the action.
    }
  }, []);

  const retry = useCallback(() => {
    try {
      portRef.current?.postMessage({
        kind: 'retry',
      } satisfies TranslationStatusBridgeMessage);
    } catch {
      // See `download`.
    }
  }, []);

  return { status, download, retry };
}
