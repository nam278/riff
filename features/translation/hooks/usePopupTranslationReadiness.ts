/**
 * Popup translation readiness probe.
 *
 * Reads the active tab's player state, fetches the video's Vietnamese caption
 * track to resolve what `Tự động` would use, checks the AI key and Chrome's
 * Translator availability. It never sends text to an AI provider, starts a
 * model download, or asks for a translation.
 */

import { useEffect, useState } from 'react';

import {
  MANUAL_AI_PROVIDER,
  OPENCODE_GO_PROVIDER,
  resolveAiProvider,
} from '@/lib/ai';
import type { TranscriptResult } from '@/lib/messages';
import {
  INDEX_KEY,
  getRiffStorage,
  isAiKeyStorageKey,
} from '@/lib/storage';
import {
  sharedTranslatorClient,
  type TranslationSource,
} from '@/lib/translation';
import {
  classifyTranscriptResponse,
  isRouteError,
  isVideoState,
} from '@/app/sidepanel/guards';
import { sendRouteMessage } from '@/app/sidepanel/messaging';

import {
  checkingPopupTranslationStatus,
  popupTranslationReadiness,
  type PopupAiState,
  type PopupOnDeviceState,
  type PopupPlayerState,
  type PopupTranslationStatus,
  type PopupYouTubeState,
} from '../popup-translation-readiness';

export type PopupTranslationReadinessPrefs = {
  enabled: boolean;
  source: TranslationSource;
  preferVietnameseCaptions: boolean;
  preferAiOverOnDevice: boolean;
};

type PlayerProbe = {
  state: PopupPlayerState;
  tabId: number | null;
  videoId: string | null;
};

/**
 * The background route waits up to 5 s for the player track plus 10 s for the
 * caption fetch, then may retry the Android fallback. This safety net sits
 * above the content-script wait; the Android retry can still exceed it, in
 * which case the row truthfully stays "unknown".
 */
const YOUTUBE_PROBE_TIMEOUT_MS = 25_000;

/**
 * Caption availability is stable for a video + native-VI preference, so the
 * short-lived popup reuses one answer across source toggles. Failures are not
 * cached: a transient ad/route error can resolve on the next attempt.
 */
const youtubeProbeCache = new Map<string, PopupYouTubeState>();

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), ms);
    void promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        window.clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

async function readPlayerState(): Promise<PlayerProbe> {
  const response = await sendRouteMessage({ type: 'GET_VIDEO_STATE' });
  if (response === null) {
    return { state: 'unknown', tabId: null, videoId: null };
  }
  if (isRouteError(response)) {
    return {
      state:
        response.error === 'no-youtube-tab' ||
        response.error === 'content-unavailable'
          ? 'none'
          : 'unknown',
      tabId: null,
      videoId: null,
    };
  }
  if (isVideoState(response)) {
    const playable = response.hasVideo && response.videoId !== null;
    return {
      state: playable ? 'watch' : 'none',
      tabId: response.tabId,
      videoId: response.videoId,
    };
  }
  return { state: 'unknown', tabId: null, videoId: null };
}

async function readYouTubeState(
  tabId: number,
  videoId: string,
  preferNativeVi: boolean,
): Promise<PopupYouTubeState> {
  const cacheKey = `${videoId}|${preferNativeVi ? 'native' : 'tlang'}`;
  const cached = youtubeProbeCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const response = await withTimeout(
    sendRouteMessage({
      type: 'FETCH_TRANSCRIPT',
      tabId,
      videoId,
      translateTo: 'vi',
      preferNativeVi,
    }),
    YOUTUBE_PROBE_TIMEOUT_MS,
  );
  const outcome = classifyTranscriptResponse(response);
  let state: PopupYouTubeState;
  if (outcome.kind === 'success') {
    state = videoCaptionState(outcome.result);
  } else if (outcome.kind === 'failure') {
    state = { kind: 'failure', reason: outcome.reason };
  } else {
    state = { kind: 'unknown' };
  }

  if (state.kind === 'native' || state.kind === 'tlang') {
    youtubeProbeCache.set(cacheKey, state);
  }
  return state;
}

function videoCaptionState(
  result: Extract<TranscriptResult, { ok: true }>,
): PopupYouTubeState {
  return result.translated === false
    ? { kind: 'native' }
    : { kind: 'tlang' };
}

async function readAiState(): Promise<PopupAiState> {
  try {
    const storage = getRiffStorage();
    const index = await storage.getIndex();
    const provider = resolveAiProvider(index.settings);

    if (provider.id === MANUAL_AI_PROVIDER.id) {
      const configured =
        provider.chatBaseUrl.length > 0 &&
        index.settings.aiModel.trim().length > 0;
      return {
        configured,
        providerLabel: provider.label,
        missing: configured ? null : 'config',
      };
    }

    const key = await storage.getAiKey(provider.id);
    return {
      configured: key !== null,
      providerLabel: provider.label,
      missing: key === null ? 'key' : null,
    };
  } catch {
    return {
      configured: false,
      providerLabel: OPENCODE_GO_PROVIDER.label,
      missing: 'key',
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

function aiConfigOf(value: unknown): string | null {
  if (value === null || typeof value !== 'object') {
    return null;
  }
  const settings = (value as { settings?: unknown }).settings;
  if (settings === null || typeof settings !== 'object') {
    return null;
  }
  const ai = settings as {
    aiProvider?: unknown;
    aiModel?: unknown;
    aiManualBaseUrl?: unknown;
  };
  if (typeof ai.aiProvider !== 'string') {
    return null;
  }
  return [ai.aiProvider, String(ai.aiModel), String(ai.aiManualBaseUrl)].join(
    '|',
  );
}

export function usePopupTranslationReadiness(
  input: PopupTranslationReadinessPrefs,
): PopupTranslationStatus | null {
  const [snapshot, setSnapshot] = useState<PopupTranslationStatus | null>(() =>
    input.enabled ? checkingPopupTranslationStatus(input.source) : null,
  );
  const [revision, setRevision] = useState(0);

  // Saving or deleting the key in the popup's own AI tab must refresh the
  // Dịch status; the key lives outside the settings snapshot the effect
  // reads, so watch storage directly.
  useEffect(() => {
    if (
      typeof chrome === 'undefined' ||
      chrome.storage?.onChanged === undefined
    ) {
      return;
    }

    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') {
        return;
      }
      if (Object.keys(changes).some((key) => isAiKeyStorageKey(key))) {
        setRevision((value) => value + 1);
        return;
      }
      const change = changes[INDEX_KEY];
      if (
        change !== undefined &&
        aiConfigOf(change.newValue) !== aiConfigOf(change.oldValue)
      ) {
        setRevision((value) => value + 1);
      }
    };

    chrome.storage.onChanged.addListener(listener);
    return () => {
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);

  useEffect(() => {
    if (!input.enabled) {
      setSnapshot(null);
      return;
    }

    let cancelled = false;
    setSnapshot(checkingPopupTranslationStatus(input.source));

    void (async () => {
      const needsPlayer =
        input.source === 'youtube' || input.source === 'auto';
      const player: PlayerProbe | null = needsPlayer
        ? await readPlayerState()
        : null;
      if (cancelled) {
        return;
      }
      const onWatch = player?.state === 'watch';
      const video =
        player !== null &&
        player.state === 'watch' &&
        player.tabId !== null &&
        player.videoId !== null
          ? { tabId: player.tabId, videoId: player.videoId }
          : null;
      const needsAi =
        input.source === 'ai' ||
        (input.source === 'auto' &&
          input.preferAiOverOnDevice &&
          onWatch);
      const needsOnDevice =
        input.source === 'on-device' ||
        (input.source === 'auto' && onWatch);

      const [youtube, ai, onDevice] = await Promise.all([
        video !== null
          ? readYouTubeState(
              video.tabId,
              video.videoId,
              input.preferVietnameseCaptions,
            )
          : Promise.resolve<PopupYouTubeState | null>(null),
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
          preferAiOverOnDevice: input.preferAiOverOnDevice,
          player: player?.state ?? 'unknown',
          youtube,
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
    revision,
  ]);

  return snapshot;
}
