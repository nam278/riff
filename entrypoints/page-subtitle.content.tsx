/**
 * Standalone subtitle strip under the YouTube player (v1.12).
 *
 * The strip is intentionally independent of the side panel: it reads a small
 * settings slice from the background, fetches captions through the background
 * router (sender tab + Android fallback), and follows the player clock. The
 * panel only owns the on/off switch; closing it never removes the strip.
 *
 * It never drives the player. Translation is optional: YouTube/on-device run
 * here, AI runs in the background because the content script cannot read the
 * key and YouTube's CSP can block the provider. Lookup reuses the same card
 * stack as the page-wide overlay, restricted to the strip's Shadow DOM.
 */

import { createRoot, type Root } from 'react-dom/client';
import {
  createShadowRootUi,
  type ShadowRootContentScriptUi,
} from 'wxt/utils/content-script-ui/shadow-root';

import { PageSubtitleBar } from '@/features/page-subtitle/components/PageSubtitleBar';
import type { Segment } from '@/lib/messages';
import { PRACTICE_MODE_CAPABILITIES, playingSegmentId } from '@/lib/modes';
import {
  PAGE_SUBTITLE_SETTINGS_REQUEST,
  isPageSubtitleAiResponse,
  isPageSubtitleSettingsMessage,
  isPageSubtitleSettingsResponse,
  isPageSubtitleTranscriptResponse,
  pickPageSubtitleSettings,
  type PageSubtitleSettings,
  type PageSubtitleTranscriptResponse,
} from '@/lib/page-subtitle';
import { DEFAULT_SETTINGS } from '@/lib/storage';
import {
  resolveTranslationSource,
  sharedTranslatorClient,
  translationForRange,
  type TranslatorAvailability,
} from '@/lib/translation';
import { hasAdStateClass } from '@/lib/youtube-dom';
import { parseYouTubeUrl } from '@/lib/youtube';

import '@/styles/page-subtitle.css';

const TICK_MS = 250;
const KEEP_ATTACHED_MS = 1_000;
const START_RETRY_MS = 2_000;
const SETTINGS_RETRY_MS = 300;
const SETTINGS_ATTEMPTS = 3;
const TRANSCRIPT_RETRY_MS = 1_000;
const TRANSCRIPT_ATTEMPTS = 3;
const ON_DEVICE_TTL_MS = 30_000;
const TRANSLATION_DEBOUNCE_MS = 250;

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',
  async main(ctx) {
    let settings: PageSubtitleSettings | null = null;
    let settingsLoaded = false;
    let settingsReceived = false;

    let segments: Segment[] | null = null;
    let youtubeCues: Segment[] | null = null;
    let loadedVideoId: string | null = null;
    let loadingVideoId: string | null = null;
    let loadToken = 0;

    let activeId: string | null = null;
    let text = '';
    let translation: string | null = null;
    let translationToken = 0;
    let adShowing = false;

    let ui: ShadowRootContentScriptUi<Root> | null = null;
    let uiPromise: Promise<ShadowRootContentScriptUi<Root>> | null = null;
    let uiEpoch = 0;
    let root: Root | null = null;
    let shadowRoot: ShadowRoot | null = null;
    let active = false;
    let autoMounted = false;
    let keepAliveId: number | null = null;
    let startRetryId: number | null = null;
    let translationTimer: number | null = null;

    const translationCache = new Map<string, string>();
    const aiPending = new Map<string, Promise<string | null>>();
    let onDeviceAvailability: {
      value: TranslatorAvailability | 'unsupported';
      at: number;
    } | null = null;
    let onDevicePending: Promise<TranslatorAvailability | 'unsupported'> | null =
      null;

    const currentVideoId = (): string | null => {
      if (location.pathname !== '/watch') {
        return null;
      }
      return parseYouTubeUrl(location.href)?.videoId ?? null;
    };

    const findVideo = (): HTMLVideoElement | null => {
      const video = document.querySelector('#movie_player video');
      return video instanceof HTMLVideoElement ? video : null;
    };

    const isAdShowing = (): boolean => {
      const player = document.querySelector('#movie_player');
      return player instanceof Element && hasAdStateClass(player.classList);
    };

    const shouldShow = (): boolean =>
      settings !== null &&
      settings.enabled &&
      !PRACTICE_MODE_CAPABILITIES[settings.practiceMode].dictation &&
      currentVideoId() !== null;

    const render = (): void => {
      if (root === null || settings === null) {
        return;
      }
      root.render(
        <PageSubtitleBar
          settings={settings}
          shadowRoot={shadowRoot}
          text={text}
          translation={translation}
        />,
      );
    };

    const ensureUi = async (): Promise<ShadowRootContentScriptUi<Root>> => {
      if (ui !== null) {
        return ui;
      }
      const epoch = uiEpoch;
      if (uiPromise === null) {
        uiPromise = createShadowRootUi<Root>(ctx, {
          name: 'riff-page-subtitle',
          position: 'inline',
          anchor: '#below',
          append: 'first',
          onMount(container, shadow, shadowHost) {
            shadowHost.setAttribute('data-riff-page-subtitle', '');
            const mountedRoot = createRoot(container);
            if (epoch === uiEpoch) {
              shadowRoot = shadow;
              root = mountedRoot;
              render();
            }
            return mountedRoot;
          },
          onRemove(mountedRoot) {
            mountedRoot?.unmount();
            if (root === mountedRoot) {
              root = null;
              shadowRoot = null;
            }
          },
        });
      }

      try {
        const mounted = await uiPromise;
        if (epoch !== uiEpoch) {
          mounted.remove();
          throw new Error('stale-page-subtitle-ui');
        }
        ui = mounted;
        return mounted;
      } catch (error) {
        if (epoch === uiEpoch) {
          uiPromise = null;
        }
        throw error;
      }
    };

    const keepAttached = (): void => {
      if (!active || ui === null || !ui.mounted) {
        return;
      }
      const below = document.querySelector('#below');
      if (below !== null && below.firstElementChild !== ui.shadowHost) {
        below.prepend(ui.shadowHost);
      }
    };

    const startKeepAlive = (): void => {
      if (keepAliveId !== null) {
        return;
      }
      keepAliveId = window.setInterval(keepAttached, KEEP_ATTACHED_MS);
    };

    const clearStartRetry = (): void => {
      if (startRetryId !== null) {
        window.clearTimeout(startRetryId);
        startRetryId = null;
      }
    };

    const scheduleStartRetry = (): void => {
      if (startRetryId !== null || !shouldShow()) {
        return;
      }
      startRetryId = window.setTimeout(() => {
        startRetryId = null;
        void start();
      }, START_RETRY_MS);
    };

    const start = async (): Promise<void> => {
      if (!shouldShow() || active) {
        return;
      }
      active = true;
      clearStartRetry();
      try {
        const mounted = await ensureUi();
        if (!active) {
          return;
        }
        if (!autoMounted) {
          mounted.autoMount();
          autoMounted = true;
        }
        startKeepAlive();
        render();
      } catch {
        active = false;
        scheduleStartRetry();
      }
    };

    const stop = (): void => {
      active = false;
      uiEpoch += 1;
      clearStartRetry();
      if (keepAliveId !== null) {
        window.clearInterval(keepAliveId);
        keepAliveId = null;
      }

      loadToken += 1;
      translationToken += 1;
      clearTranslationTimer();
      segments = null;
      youtubeCues = null;
      loadedVideoId = null;
      loadingVideoId = null;
      activeId = null;
      text = '';
      translation = null;
      adShowing = false;
      translationCache.clear();
      aiPending.clear();

      ui?.remove();
      ui = null;
      uiPromise = null;
      root = null;
      shadowRoot = null;
      autoMounted = false;
    };

    const requestSettings = async (): Promise<PageSubtitleSettings | null> => {
      for (let attempt = 0; attempt < SETTINGS_ATTEMPTS; attempt += 1) {
        try {
          const response: unknown = await chrome.runtime.sendMessage(
            PAGE_SUBTITLE_SETTINGS_REQUEST,
          );
          if (isPageSubtitleSettingsResponse(response) && response.ok) {
            return response.settings;
          }
        } catch {
          // The worker may still be starting; retry briefly.
        }
        if (attempt < SETTINGS_ATTEMPTS - 1) {
          await delay(SETTINGS_RETRY_MS);
        }
      }
      return null;
    };

    const requestTranscript = async (
      videoId: string,
      translateTo?: 'vi',
      preferNativeVi = false,
    ): Promise<PageSubtitleTranscriptResponse | null> => {
      try {
        const response: unknown = await chrome.runtime.sendMessage({
          type: 'PAGE_SUBTITLE_TRANSCRIPT',
          videoId,
          ...(translateTo === 'vi' ? { translateTo: 'vi' as const } : {}),
          ...(preferNativeVi ? { preferNativeVi: true as const } : {}),
        });
        return isPageSubtitleTranscriptResponse(response) ? response : null;
      } catch {
        return null;
      }
    };

    const loadEnglish = async (
      videoId: string,
      token: number,
    ): Promise<Segment[] | null> => {
      for (let attempt = 0; attempt < TRANSCRIPT_ATTEMPTS; attempt += 1) {
        if (token !== loadToken) {
          return null;
        }
        const response = await requestTranscript(videoId);
        if (token !== loadToken) {
          return null;
        }
        // A transcript-level failure (no captions, live, blocked) is final.
        // Only transport/content-unavailable failures are retried.
        if (response !== null && response.ok && !response.result.ok) {
          return null;
        }
        if (
          response !== null &&
          response.ok &&
          response.result.ok &&
          response.result.videoId === videoId
        ) {
          return response.result.segments;
        }
        if (attempt < TRANSCRIPT_ATTEMPTS - 1) {
          await delay(TRANSCRIPT_RETRY_MS);
        }
      }
      return null;
    };

    const reload = async (): Promise<void> => {
      const videoId = currentVideoId();
      if (videoId === null) {
        return;
      }
      if (loadingVideoId === videoId) {
        return;
      }

      const token = ++loadToken;
      loadingVideoId = videoId;
      loadedVideoId = videoId;
      segments = null;
      youtubeCues = null;
      activeId = null;
      text = '';
      translation = null;
      translationToken += 1;
      clearTranslationTimer();
      translationCache.clear();
      aiPending.clear();
      render();

      const next = await loadEnglish(videoId, token);
      if (token !== loadToken || currentVideoId() !== videoId) {
        return;
      }
      loadingVideoId = null;
      segments = next;
      tick();
    };

    const ensureYouTubeCues = async (
      videoId: string,
      preferNativeVi: boolean,
    ): Promise<Segment[] | null> => {
      if (youtubeCues !== null) {
        return youtubeCues;
      }
      const response = await requestTranscript(
        videoId,
        'vi',
        preferNativeVi,
      );
      if (
        loadedVideoId !== videoId ||
        (settings?.preferVietnameseCaptions === true) !== preferNativeVi
      ) {
        return null;
      }
      if (
        response !== null &&
        response.ok &&
        response.result.ok &&
        response.result.videoId === videoId &&
        response.result.lang.toLowerCase().startsWith('vi')
      ) {
        youtubeCues = response.result.segments;
        return youtubeCues;
      }
      // Cache the failure so every subtitle change does not refetch it. A new
      // video or a translation-settings change clears this.
      youtubeCues = [];
      return null;
    };

    const readOnDeviceAvailability = async (): Promise<
      TranslatorAvailability | 'unsupported'
    > => {
      const now = Date.now();
      if (
        onDeviceAvailability !== null &&
        now - onDeviceAvailability.at < ON_DEVICE_TTL_MS
      ) {
        return onDeviceAvailability.value;
      }
      if (onDevicePending !== null) {
        return onDevicePending;
      }

      const client = sharedTranslatorClient();
      if (client === null) {
        onDeviceAvailability = { value: 'unsupported', at: now };
        return 'unsupported';
      }

      onDevicePending = client
        .availability()
        .then((value) => {
          onDeviceAvailability = { value, at: Date.now() };
          return value;
        })
        .catch(() => {
          onDeviceAvailability = { value: 'unavailable', at: Date.now() };
          return 'unavailable' as const;
        })
        .finally(() => {
          onDevicePending = null;
        });
      return onDevicePending;
    };

    const translateSegment = async (
      segment: Segment,
    ): Promise<string | null> => {
      const current = settings;
      const videoId = loadedVideoId;
      if (
        current === null ||
        !current.translationEnabled ||
        videoId === null
      ) {
        return null;
      }

      let source = current.translationSource;
      if (source === 'auto') {
        source = resolveTranslationSource(
          'auto',
          await readOnDeviceAvailability(),
        );
      }

      if (source === 'youtube') {
        const cues = await ensureYouTubeCues(
          videoId,
          current.preferVietnameseCaptions,
        );
        return cues === null
          ? null
          : translationForRange(cues, segment.startMs, segment.endMs);
      }

      if (source === 'on-device') {
        const client = sharedTranslatorClient();
        if (client === null) {
          return null;
        }
        const availability = await readOnDeviceAvailability();
        if (availability !== 'available') {
          return null;
        }
        try {
          return await client.translate(segment.text);
        } catch {
          return null;
        }
      }

      if (source === 'ai') {
        const pending = aiPending.get(segment.text);
        if (pending !== undefined) {
          return pending;
        }
        const request = (async () => {
          try {
            const response: unknown = await chrome.runtime.sendMessage({
              type: 'PAGE_SUBTITLE_TRANSLATE_AI',
              videoId,
              text: segment.text,
            });
            if (isPageSubtitleAiResponse(response) && response.ok) {
              return response.translation;
            }
            return null;
          } catch {
            return null;
          }
        })();
        aiPending.set(segment.text, request);
        const result = await request;
        aiPending.delete(segment.text);
        return result;
      }

      return null;
    };

    const clearTranslationTimer = (): void => {
      if (translationTimer !== null) {
        window.clearTimeout(translationTimer);
        translationTimer = null;
      }
    };

    const finishTranslation = async (
      segment: Segment,
      key: string,
      token: number,
    ): Promise<void> => {
      const result = await translateSegment(segment);
      if (
        token !== translationToken ||
        activeId !== segment.id ||
        loadedVideoId === null ||
        currentVideoId() !== loadedVideoId
      ) {
        return;
      }
      translation = result;
      if (result !== null) {
        translationCache.set(key, result);
      }
      render();
    };

    const updateTranslation = (segment: Segment): void => {
      clearTranslationTimer();
      if (settings === null || !settings.translationEnabled) {
        translation = null;
        render();
        return;
      }

      const key = `${loadedVideoId ?? ''}|${segment.id}|${settings.translationSource}|${segment.text}`;
      const cached = translationCache.get(key);
      if (cached !== undefined) {
        translation = cached;
        render();
        return;
      }

      const token = ++translationToken;
      translation = null;
      render();

      // A seek can cross several segments quickly; debounce so only the
      // sentence the learner actually stops on reaches a translator/AI.
      translationTimer = window.setTimeout(() => {
        translationTimer = null;
        void finishTranslation(segment, key, token);
      }, TRANSLATION_DEBOUNCE_MS);
    };

    const tick = (): void => {
      if (!settingsLoaded || settings === null) {
        return;
      }
      if (
        !settings.enabled ||
        PRACTICE_MODE_CAPABILITIES[settings.practiceMode].dictation
      ) {
        if (active) {
          stop();
        }
        return;
      }

      const videoId = currentVideoId();
      if (videoId === null) {
        if (active) {
          stop();
        }
        return;
      }

      if (!active && startRetryId === null) {
        void start();
      }
      if (videoId !== loadedVideoId && loadingVideoId !== videoId) {
        void reload();
        return;
      }

      const ad = isAdShowing();
      if (ad !== adShowing) {
        adShowing = ad;
        if (ad) {
          activeId = null;
          text = '';
          translation = null;
          translationToken += 1;
          clearTranslationTimer();
          render();
        }
      }
      if (ad) {
        return;
      }

      if (loadingVideoId === videoId) {
        return;
      }

      if (segments === null) {
        if (text.length > 0) {
          activeId = null;
          text = '';
          translation = null;
          translationToken += 1;
          clearTranslationTimer();
          render();
        }
        return;
      }

      const video = findVideo();
      if (video === null || !Number.isFinite(video.currentTime)) {
        if (text.length > 0) {
          activeId = null;
          text = '';
          translation = null;
          translationToken += 1;
          clearTranslationTimer();
          render();
        }
        return;
      }

      const id = playingSegmentId(segments, video.currentTime * 1000);
      if (id === activeId) {
        return;
      }

      const segment =
        id === null
          ? null
          : (segments.find((candidate) => candidate.id === id) ?? null);
      activeId = id;
      translationToken += 1;
      translation = null;
      text = segment?.text ?? '';
      render();
      if (segment !== null) {
        void updateTranslation(segment);
      }
    };

    const applySettings = (next: PageSubtitleSettings): void => {
      const previous = settings;
      settings = next;

      const translationChanged =
        previous === null ||
        previous.translationEnabled !== next.translationEnabled ||
        previous.translationSource !== next.translationSource ||
        previous.preferVietnameseCaptions !==
          next.preferVietnameseCaptions;
      const modeChanged =
        previous === null || previous.practiceMode !== next.practiceMode;

      if (translationChanged) {
        translationToken += 1;
        clearTranslationTimer();
        translationCache.clear();
        youtubeCues = null;
        onDeviceAvailability = null;
        onDevicePending = null;
        translation = null;
        // Recompute the active segment so a source/enable change starts a new
        // request even when the player has not moved.
        activeId = null;
      }

      if (
        !next.enabled ||
        PRACTICE_MODE_CAPABILITIES[next.practiceMode].dictation
      ) {
        stop();
        return;
      }

      render();
      void start();

      if (currentVideoId() !== loadedVideoId) {
        void reload();
      } else if (modeChanged || translationChanged) {
        tick();
      }
    };

    const handleNavigate = (): void => {
      tick();
    };

    const handleRuntimeMessage = (message: unknown): void => {
      if (isPageSubtitleSettingsMessage(message)) {
        settingsReceived = true;
        applySettings(message.settings);
      }
    };

    chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    document.addEventListener('yt-navigate-finish', handleNavigate);
    document.addEventListener('yt-page-data-updated', handleNavigate);
    const tickId = window.setInterval(tick, TICK_MS);

    const initial = await requestSettings();
    settingsLoaded = true;
    if (!settingsReceived) {
      applySettings(initial ?? pickPageSubtitleSettings(DEFAULT_SETTINGS));
    }
    tick();

    ctx.onInvalidated(() => {
      window.clearInterval(tickId);
      chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
      document.removeEventListener('yt-navigate-finish', handleNavigate);
      document.removeEventListener('yt-page-data-updated', handleNavigate);
      stop();
    });
  },
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
