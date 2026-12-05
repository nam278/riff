/**
 * Popup translation readiness probe.
 *
 * Reads only cheap, local signals: the active tab's player state, whether the
 * configured AI provider has a key, and Chrome's Translator availability. It
 * deliberately never fetches captions, requests a translation or starts a
 * model download; those stay in the side panel/page subtitle.
 */

import { useEffect, useState } from 'react';

import { OPENCODE_GO_PROVIDER, getAiProvider } from '@/lib/ai';
import { getRiffStorage } from '@/lib/storage';
import {
  sharedTranslatorClient,
  type TranslationSource,
} from '@/lib/translation';
import { isRouteError, isVideoState } from '@/app/sidepanel/guards';
import { sendRouteMessage } from '@/app/sidepanel/messaging';

import {
  checkingPopupTranslationStatus,
  popupTranslationReadiness,
  type PopupAiState,
  type PopupOnDeviceState,
  type PopupPlayerState,
  type PopupTranslationStatus,
} from '../popup-translation-readiness';

export type PopupTranslationReadinessInput = {
  enabled: boolean;
  source: TranslationSource;
  preferVietnameseCaptions: boolean;
  preferAiOverOnDevice: boolean;
};

async function readPlayerState(): Promise<PopupPlayerState> {
  const response = await sendRouteMessage({ type: 'GET_VIDEO_STATE' });
  if (response === null) {
    return 'unknown';
  }
  if (isRouteError(response)) {
    return response.error === 'no-youtube-tab' ||
      response.error === 'content-unavailable'
      ? 'none'
      : 'unknown';
  }
  if (isVideoState(response)) {
    return response.hasVideo && response.videoId !== null ? 'watch' : 'none';
  }
  return 'unknown';
}

async function readAiState(): Promise<PopupAiState> {
  try {
    const storage = getRiffStorage();
    const index = await storage.getIndex();
    const provider =
      getAiProvider(index.settings.aiProvider) ?? OPENCODE_GO_PROVIDER;
    const key = await storage.getAiKey(provider.id);
    return { configured: key !== null, providerLabel: provider.label };
  } catch {
    return {
      configured: false,
      providerLabel: OPENCODE_GO_PROVIDER.label,
    };
  }
}

async function readOnDeviceState(): Promise<PopupOnDeviceState> {
  const client = sharedTranslatorClient();
  if (client === null) {
    return 'unsupported';
  }
  try {
    return await client.availability();
  } catch {
    return 'unknown';
  }
}

export function usePopupTranslationReadiness(
  input: PopupTranslationReadinessInput,
): PopupTranslationStatus | null {
  const [snapshot, setSnapshot] = useState<PopupTranslationStatus | null>(() =>
    input.enabled ? checkingPopupTranslationStatus(input.source) : null,
  );

  useEffect(() => {
    if (!input.enabled) {
      setSnapshot(null);
      return;
    }

    let cancelled = false;
    setSnapshot(checkingPopupTranslationStatus(input.source));

    const needsPlayer = input.source === 'youtube' || input.source === 'auto';
    const needsAi =
      input.source === 'ai' ||
      (input.source === 'auto' && input.preferAiOverOnDevice);
    const needsOnDevice = input.source === 'on-device';

    void (async () => {
      const [player, ai, onDevice] = await Promise.all([
        needsPlayer
          ? readPlayerState()
          : Promise.resolve<PopupPlayerState>('unknown'),
        needsAi ? readAiState() : Promise.resolve<PopupAiState | null>(null),
        needsOnDevice
          ? readOnDeviceState()
          : Promise.resolve<PopupOnDeviceState | null>(null),
      ]);
      if (cancelled) {
        return;
      }
      setSnapshot(
        popupTranslationReadiness({
          enabled: input.enabled,
          source: input.source,
          preferVietnameseCaptions: input.preferVietnameseCaptions,
          preferAiOverOnDevice: input.preferAiOverOnDevice,
          player,
          ai,
          onDevice,
        }),
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [
    input.enabled,
    input.source,
    input.preferVietnameseCaptions,
    input.preferAiOverOnDevice,
  ]);

  return snapshot;
}
