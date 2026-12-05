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
 *
 * v1.16 defaults the strip to a read-only overlay inside `#movie_player`
 * (YouTube caption position, visible in fullscreen). Turning the setting off
 * keeps the original full-width row under the player in `#below`.
 */

import { createRoot, type Root } from 'react-dom/client';
import {
  createShadowRootUi,
  type ShadowRootContentScriptUi,
} from 'wxt/utils/content-script-ui/shadow-root';

import { PageSubtitleBar } from '@/features/page-subtitle/components/PageSubtitleBar';
import type { Segment, TranscriptFailureReason } from '@/lib/messages';
import { PRACTICE_MODE_CAPABILITIES, playingSegmentId } from '@/lib/modes';
import {
  PAGE_SUBTITLE_SETTINGS_REQUEST,
  isFinalPageSubtitleTranscriptFailure,
  isFinalPageSubtitleTranslationFailure,
  isPageSubtitleAiBatchResponse,
  isPageSubtitleAiResponse,
  isPageSubtitleSettingsMessage,
  isPageSubtitleSettingsResponse,
  isPageSubtitleTranscriptResponse,
  pageSubtitleAiPrefetchEligible,
  pageSubtitleAiPrefetchTargets,
  pageSubtitleRetryDelayMs,
  pageSubtitleTranslationRetryDelayMs,
  pickPageSubtitleSettings,
  PAGE_SUBTITLE_AI_BATCH_MAX,
  PAGE_SUBTITLE_HOST_MOVED_EVENT,
  type PageSubtitleSettings,
  type PageSubtitleTranscriptResponse,
} from '@/lib/page-subtitle';
import { DEFAULT_SETTINGS } from '@/lib/storage';
import {
  allowsOnDeviceFallback,
  nextAiContextTargets,
  previousSegmentText,
  readOnDeviceTranslation,
  sharedTranslatorClient,
  translationForRange,
  writeOnDeviceTranslation,
  type AiTranslationContextTarget,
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
const ON_DEVICE_TTL_MS = 30_000;
const TRANSLATION_DEBOUNCE_MS = 250;
/** AI is the slowest source; the batch guard owns how many rows can warm. */
const AI_PREFETCH_DELAY_MS = 500;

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
    /** `true` = `tlang=vi`, `false` = existing VI track, `null` = unknown. */
    let youtubeCuesTranslated: boolean | null = null;
    let loadedVideoId: string | null = null;
    let loadingVideoId: string | null = null;
    let loadToken = 0;
    /** The video the current retry backoff belongs to. */
    let retryVideoId: string | null = null;
    let loadFailures = 0;
    /** Epoch ms; `Infinity` means the failure is final for this video. */
    let nextLoadAt = 0;
    let cueFailures = 0;
    let youtubeCuesNextAt = 0;
    /** A cue fetch that cannot succeed for this video (no VI + not translatable). */
    let youtubeCuesFinal = false;
    /** A shared in-flight VI fetch so overlapping seeks do not drop the result. */
    let youtubeCuesJob: {
      key: string;
      promise: Promise<{ segments: Segment[]; translated: boolean } | null>;
    } | null = null;

    let activeId: string | null = null;
    let text = '';
    let translation: string | null = null;
    let translationToken = 0;
    let prefetchTimer: number | null = null;
    let prefetchGeneration = 0;
    let prefetchQueue: AiTranslationContextTarget[] = [];
    /** Changes when a new queue is installed; an old failure must not clear it. */
    let prefetchQueueToken = 0;
    let prefetchRunning = false;
    let adShowing = false;

    let ui: ShadowRootContentScriptUi<Root> | null = null;
    let uiPromise: Promise<ShadowRootContentScriptUi<Root>> | null = null;
    let uiEpoch = 0;
    let root: Root | null = null;
    let shadowRoot: ShadowRoot | null = null;
    let active = false;
    let keepAliveId: number | null = null;
    let startRetryId: number | null = null;
    let translationTimer: number | null = null;
    let cueRetryTimer: number | null = null;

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

    type SubtitlePlacement = 'in-video' | 'below';

    /**
     * Chrome closes a showing popover when its shadow host moves, without a
     * `toggle` event. Tell the lookup stack so it clears the invisible card
     * instead of keeping stale state.
     */
    const announceHostMove = (): void => {
      window.dispatchEvent(new CustomEvent(PAGE_SUBTITLE_HOST_MOVED_EVENT));
    };

    /**
     * v1.16: one source of truth for the strip's two homes. The attribute
     * drives the CSS, `prepend` keeps the v1.12 first-child row, and `target`
     * is the only DOM lookup mount and keep-alive need.
     */
    const resolvePlacement = (): {
      attribute: SubtitlePlacement;
      target: Element | null;
      prepend: boolean;
    } => {
      const inVideo = settings?.inVideo === true;
      return {
        attribute: inVideo ? 'in-video' : 'below',
        target: document.querySelector(inVideo ? '#movie_player' : '#below'),
        prepend: !inVideo,
      };
    };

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
          // Manual mount (not autoMount): the host can live in the player or
          // under it, and keepAttached follows moves/re-renders without
          // recreating the React root.
          anchor: () => resolvePlacement().target ?? undefined,
          append: (anchor, host) => {
            if (resolvePlacement().prepend) {
              anchor.prepend(host);
            } else {
              anchor.append(host);
            }
          },
          onMount(container, shadow, shadowHost) {
            shadowHost.setAttribute('data-riff-page-subtitle', '');
            shadowHost.setAttribute(
              'data-riff-page-subtitle-placement',
              resolvePlacement().attribute,
            );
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

    /**
     * v1.16: one live host, two homes. In-video mode lives inside the player
     * so fullscreen and the player clock stay together; below mode keeps the
     * original first-child row. Re-appending after a SPA re-render is enough
     * because the shadow root/React root survives the move.
     */
    const syncHostPlacement = (): void => {
      if (ui === null || !ui.mounted) {
        return;
      }
      const { attribute, target, prepend } = resolvePlacement();
      if (
        ui.shadowHost.getAttribute('data-riff-page-subtitle-placement') !==
        attribute
      ) {
        ui.shadowHost.setAttribute(
          'data-riff-page-subtitle-placement',
          attribute,
        );
      }

      if (target === null) {
        return;
      }
      if (prepend) {
        if (target.firstElementChild !== ui.shadowHost) {
          target.prepend(ui.shadowHost);
          announceHostMove();
        }
        return;
      }
      if (ui.shadowHost.parentElement !== target) {
        target.append(ui.shadowHost);
        announceHostMove();
      }
    };

    const keepAttached = (): void => {
      if (!active || ui === null || !ui.mounted) {
        return;
      }
      syncHostPlacement();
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
        if (mounted.mounted === undefined) {
          mounted.mount();
        }
        syncHostPlacement();
        startKeepAlive();
        render();
      } catch {
        active = false;
        scheduleStartRetry();
      }
    };

    const clearCueRetry = (): void => {
      if (cueRetryTimer !== null) {
        window.clearTimeout(cueRetryTimer);
        cueRetryTimer = null;
      }
    };

    const clearSentence = (): void => {
      cancelAiPrefetch();
      if (activeId === null && text === '' && translation === null) {
        return;
      }
      activeId = null;
      text = '';
      translation = null;
      translationToken += 1;
      clearTranslationTimer();
      clearCueRetry();
      render();
    };

    /** Retry the active sentence after a failed VI cue fetch. */
    const scheduleCueRetry = (): void => {
      clearCueRetry();
      if (youtubeCuesFinal || cueFailures === 0) {
        return;
      }
      if (segments === null || activeId === null) {
        return;
      }
      const delay = Math.max(0, youtubeCuesNextAt - Date.now());
      cueRetryTimer = window.setTimeout(() => {
        cueRetryTimer = null;
        if (settings === null || !settings.translationEnabled) {
          return;
        }
        if (isAdShowing()) {
          return;
        }
        const segment = segments?.find((candidate) => candidate.id === activeId);
        if (segment) {
          void updateTranslation(segment);
        }
      }, delay);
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
      clearCueRetry();
      segments = null;
      youtubeCues = null;
      youtubeCuesTranslated = null;
      youtubeCuesFinal = false;
      youtubeCuesJob = null;
      youtubeCuesNextAt = 0;
      cueFailures = 0;
      loadFailures = 0;
      nextLoadAt = 0;
      retryVideoId = null;
      loadedVideoId = null;
      loadingVideoId = null;
      activeId = null;
      text = '';
      translation = null;
      adShowing = false;
      translationCache.clear();
      aiPending.clear();
      cancelAiPrefetch();

      ui?.remove();
      ui = null;
      uiPromise = null;
      root = null;
      shadowRoot = null;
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

    type EnglishLoadOutcome =
      | { kind: 'ok'; segments: Segment[] }
      | { kind: 'failed'; reason: TranscriptFailureReason | 'transport' };

    /**
     * One English attempt (plus transport retries handled by the caller's
     * backoff). A transcript-level failure is returned with its reason so the
     * strip can distinguish "no captions" from a transient fetch/parse race.
     */
    const loadEnglish = async (
      videoId: string,
      token: number,
    ): Promise<EnglishLoadOutcome> => {
      if (token !== loadToken) {
        return { kind: 'failed', reason: 'transport' };
      }
      const response = await requestTranscript(videoId);
      if (token !== loadToken) {
        return { kind: 'failed', reason: 'transport' };
      }
      if (response !== null && response.ok) {
        if (!response.result.ok) {
          return { kind: 'failed', reason: response.result.reason };
        }
        if (response.result.videoId === videoId) {
          return { kind: 'ok', segments: response.result.segments };
        }
        // A reply for another video is a navigation race, not an answer for
        // this video.
        return { kind: 'failed', reason: 'transport' };
      }
      return { kind: 'failed', reason: 'transport' };
    };

    const reload = async (): Promise<void> => {
      const videoId = currentVideoId();
      if (videoId === null) {
        return;
      }
      if (loadingVideoId === videoId) {
        return;
      }
      // A pre-roll/mid-roll ad owns the player: fetching now would answer
      // "no captions" for the ad's video. The next tick after the ad starts a
      // clean load.
      if (isAdShowing()) {
        nextLoadAt = 0;
        return;
      }

      if (retryVideoId !== videoId) {
        retryVideoId = videoId;
        loadFailures = 0;
        nextLoadAt = 0;
      }

      const token = ++loadToken;
      loadingVideoId = videoId;
      loadedVideoId = videoId;
      segments = null;
      youtubeCues = null;
      youtubeCuesTranslated = null;
      youtubeCuesFinal = false;
      youtubeCuesJob = null;
      youtubeCuesNextAt = 0;
      cueFailures = 0;
      clearCueRetry();
      activeId = null;
      text = '';
      translation = null;
      translationToken += 1;
      clearTranslationTimer();
      translationCache.clear();
      aiPending.clear();
      cancelAiPrefetch();
      render();

      const outcome = await loadEnglish(videoId, token);
      if (token !== loadToken || currentVideoId() !== videoId) {
        return;
      }
      loadingVideoId = null;
      segments = outcome.kind === 'ok' ? outcome.segments : null;

      if (outcome.kind === 'ok') {
        loadFailures = 0;
        nextLoadAt = 0;
      } else {
        const final =
          outcome.reason !== 'transport' &&
          isFinalPageSubtitleTranscriptFailure(outcome.reason, {
            adShowing: isAdShowing(),
          });
        if (final) {
          loadFailures = 0;
          nextLoadAt = Number.POSITIVE_INFINITY;
        } else {
          loadFailures += 1;
          nextLoadAt = Date.now() + pageSubtitleRetryDelayMs(loadFailures);
        }
      }
      tick();
    };

    const ensureYouTubeCues = async (
      videoId: string,
      preferNativeVi: boolean,
    ): Promise<{ segments: Segment[]; translated: boolean } | null> => {
      if (youtubeCues !== null && youtubeCues.length > 0) {
        return {
          segments: youtubeCues,
          translated: youtubeCuesTranslated !== false,
        };
      }
      if (youtubeCuesFinal) {
        return null;
      }
      const now = Date.now();
      if (now < youtubeCuesNextAt) {
        scheduleCueRetry();
        return null;
      }

      const key = `${videoId}|${preferNativeVi ? 'native' : 'auto'}`;
      if (youtubeCuesJob !== null) {
        // A seek made while the fetch is in flight should share its result
        // instead of losing the sentence waiting for it.
        return youtubeCuesJob.key === key ? youtubeCuesJob.promise : null;
      }

      const job: {
        key: string;
        promise: Promise<{ segments: Segment[]; translated: boolean } | null>;
      } = { key, promise: Promise.resolve(null) };
      youtubeCuesJob = job;
      job.promise = (async (): Promise<{
        segments: Segment[];
        translated: boolean;
      } | null> => {
        try {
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
            response.result.videoId === videoId
          ) {
            if (response.result.lang.toLowerCase().startsWith('vi')) {
              youtubeCues = response.result.segments;
              // An older content script may omit `translated`; treat unknown
              // as tlang so AI keeps precedence instead of being skipped.
              youtubeCuesTranslated = response.result.translated !== false;
              youtubeCuesFinal = false;
              cueFailures = 0;
              youtubeCuesNextAt = 0;
              clearCueRetry();
              return {
                segments: youtubeCues,
                translated: youtubeCuesTranslated,
              };
            }
            // An old content script ignores `translateTo` and answers in
            // English; retrying cannot change that build.
            youtubeCues = [];
            youtubeCuesTranslated = null;
            youtubeCuesFinal = true;
            return null;
          }

          const reason: TranscriptFailureReason | 'fetch-failed' =
            response !== null && response.ok && !response.result.ok
              ? response.result.reason
              : 'fetch-failed';
          if (isFinalPageSubtitleTranslationFailure(reason)) {
            youtubeCues = [];
            youtubeCuesTranslated = null;
            youtubeCuesFinal = true;
            cueFailures = 0;
            youtubeCuesNextAt = 0;
            clearCueRetry();
            return null;
          }

          // Cache the failure but retry after a backoff: a cue fetch can race
          // an ad, a SPA transition, or a slow caption track. A new video or a
          // translation-settings change clears this.
          cueFailures += 1;
          youtubeCues = [];
          youtubeCuesTranslated = null;
          youtubeCuesNextAt =
            Date.now() + pageSubtitleTranslationRetryDelayMs(cueFailures);
          scheduleCueRetry();
          return null;
        } finally {
          if (youtubeCuesJob === job) {
            youtubeCuesJob = null;
          }
        }
      })();
      return job.promise;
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

    /**
     * One AI request per context + text, shared by the active sentence and its
     * prefetch chain. The background owns the key and persistent cache; this
     * map only stops a prefetch and a just-activated sentence from requesting
     * twice under the same context.
     */
    const translateWithAi = async (
      segment: Pick<Segment, 'id' | 'text'>,
      videoId: string,
      contextOverride?: string,
    ): Promise<string | null> => {
      const context =
        contextOverride ?? previousSegmentText(segments ?? [], segment.id);
      const pendingKey = `${context}\u0000${segment.text}`;
      const pending = aiPending.get(pendingKey);
      if (pending !== undefined) {
        return pending;
      }
      const request = (async () => {
        try {
          const response: unknown = await chrome.runtime.sendMessage({
            type: 'PAGE_SUBTITLE_TRANSLATE_AI',
            videoId,
            text: segment.text,
            context,
          });
          if (isPageSubtitleAiResponse(response) && response.ok) {
            return response.translation;
          }
          return null;
        } catch {
          return null;
        }
      })();
      aiPending.set(pendingKey, request);
      try {
        return await request;
      } finally {
        aiPending.delete(pendingKey);
      }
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
      const autoPreferAi =
        source === 'auto' && current.preferAiOverOnDevice;
      if (source === 'youtube' || source === 'auto') {
        const youtube = await ensureYouTubeCues(
          videoId,
          current.preferVietnameseCaptions,
        );
        const youtubeText =
          youtube === null
            ? null
            : translationForRange(
                youtube.segments,
                segment.startMs,
                segment.endMs,
              );

        if (!autoPreferAi) {
          if (youtubeText !== null) {
            return youtubeText;
          }
          if (!allowsOnDeviceFallback(source)) {
            return null;
          }
          // `auto` only: YouTube failed or has no cue for this sentence.
          source = 'on-device';
        } else {
          // Native VI track wins outright. A tlang track waits for AI.
          if (
            youtube !== null &&
            !youtube.translated &&
            youtubeText !== null
          ) {
            return youtubeText;
          }

          const aiText = await translateWithAi(segment, videoId);
          if (aiText !== null) {
            return aiText;
          }

          if (youtubeText !== null) {
            return youtubeText;
          }

          // A native VI track exists but has no cue for this sentence. Ask
          // specifically for tlang=vi before on-device. This fallback only
          // serves the active line; the shared native cue cache stays intact.
          if (youtube !== null && !youtube.translated) {
            const response = await requestTranscript(videoId, 'vi', false);
            if (
              response !== null &&
              response.ok &&
              response.result.ok &&
              response.result.videoId === videoId &&
              response.result.lang.toLowerCase().startsWith('vi')
            ) {
              const tlangText = translationForRange(
                response.result.segments,
                segment.startMs,
                segment.endMs,
              );
              if (tlangText !== null) {
                return tlangText;
              }
            }
          }
          source = 'on-device';
        }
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
        const cached = readOnDeviceTranslation(segment.text);
        if (cached !== undefined) {
          return cached;
        }
        try {
          const translated = await client.translate(segment.text);
          writeOnDeviceTranslation(segment.text, translated);
          return translated;
        } catch {
          return null;
        }
      }

      if (source === 'ai') {
        return translateWithAi(segment, videoId);
      }

      return null;
    };

    const clearTranslationTimer = (): void => {
      if (translationTimer !== null) {
        window.clearTimeout(translationTimer);
        translationTimer = null;
      }
    };

    /**
     * Stop the AI prefetch chain. Bumping the generation rejects a result that
     * was already in flight when the cache was cleared, the video moved, or
     * translation was turned off. A plain sentence change only replaces the
     * pending queue, so current work can still finish and warm a later row.
     */
    const cancelAiPrefetch = (): void => {
      prefetchGeneration += 1;
      prefetchQueue = [];
      prefetchQueueToken += 1;
      if (prefetchTimer !== null) {
        window.clearTimeout(prefetchTimer);
        prefetchTimer = null;
      }
    };

    const requestAiBatch = async (
      videoId: string,
      targets: readonly AiTranslationContextTarget[],
    ): Promise<string[] | null> => {
      try {
        const response: unknown = await chrome.runtime.sendMessage({
          type: 'PAGE_SUBTITLE_TRANSLATE_AI_BATCH',
          videoId,
          targets: targets.map(({ text, context }) => ({ text, context })),
        });
        if (isPageSubtitleAiBatchResponse(response) && response.ok) {
          return response.translations;
        }
        return null;
      } catch {
        return null;
      }
    };

    const translationCacheKey = (
      segment: Pick<Segment, 'id' | 'text'>,
    ): string =>
      `${loadedVideoId ?? ''}|${segment.id}|${settings?.translationSource ?? ''}|${settings?.preferAiOverOnDevice ? 'ai' : 'device'}|${settings?.preferVietnameseCaptions ? 'native' : 'auto'}|${segment.text}`;

    /**
     * Warm the next AI translations in one batch. The active sentence keeps
     * its own single request; a failed or misaligned batch falls back to the
     * sequential path so one bad response cannot blank several rows.
     */
    const runAiPrefetchQueue = async (generation: number): Promise<void> => {
      if (prefetchRunning) {
        return;
      }
      prefetchRunning = true;
      const videoId = loadedVideoId;
      try {
        while (prefetchQueue.length > 0) {
          if (generation !== prefetchGeneration) {
            // A newer generation owns the queue now; leave it for the restart
            // in `finally` instead of reviving stale targets.
            return;
          }
          if (
            videoId === null ||
            settings === null ||
            !pageSubtitleAiPrefetchEligible(settings, {
              loaded: youtubeCues !== null,
            }) ||
            loadedVideoId !== videoId ||
            currentVideoId() !== videoId
          ) {
            prefetchQueue = [];
            return;
          }

          const queueToken = prefetchQueueToken;
          const batch = prefetchQueue.splice(0, PAGE_SUBTITLE_AI_BATCH_MAX);
          const pending = batch.filter(
            (target) => !translationCache.has(translationCacheKey(target)),
          );
          if (pending.length === 0) {
            continue;
          }

          const translations = await requestAiBatch(videoId, pending);
          if (generation !== prefetchGeneration) {
            return;
          }
          if (loadedVideoId !== videoId || currentVideoId() !== videoId) {
            prefetchQueue = [];
            return;
          }
          if (
            translations !== null &&
            translations.length === pending.length
          ) {
            pending.forEach((target, index) => {
              translationCache.set(
                translationCacheKey(target),
                translations[index]!,
              );
            });
            continue;
          }

          // Batch unavailable or misaligned: request the lines one by one,
          // each with its own context so the v2 cache identity still matches.
          for (const target of pending) {
            if (
              generation !== prefetchGeneration ||
              settings === null ||
              !pageSubtitleAiPrefetchEligible(settings, {
                loaded: youtubeCues !== null,
              }) ||
              loadedVideoId !== videoId ||
              currentVideoId() !== videoId
            ) {
              prefetchQueue = [];
              return;
            }
            const result = await translateWithAi(
              target,
              videoId,
              target.context,
            );
            if (generation !== prefetchGeneration) {
              return;
            }
            if (loadedVideoId !== videoId || currentVideoId() !== videoId) {
              prefetchQueue = [];
              return;
            }
            if (result === null) {
              // A missing key or rate limit would fail the whole queue; stop
              // and let the next active sentence retry instead of hammering.
              // If a sentence change already filled a newer queue, keep it.
              if (queueToken === prefetchQueueToken) {
                prefetchQueue = [];
              }
              return;
            }
            translationCache.set(translationCacheKey(target), result);
          }
        }
      } finally {
        prefetchRunning = false;
        // A sentence change can fill the queue while the previous request is
        // still settling; process that queue under the current generation.
        if (prefetchQueue.length > 0) {
          void runAiPrefetchQueue(prefetchGeneration);
        }
      }
    };

    const scheduleAiPrefetch = (segment: Segment): void => {
      if (prefetchTimer !== null) {
        window.clearTimeout(prefetchTimer);
        prefetchTimer = null;
      }
      // Drop targets that have not started yet; replacing them with the new
      // active sentence's next rows keeps the queue aligned with the clock.
      prefetchQueue = [];
      if (
        settings === null ||
        !pageSubtitleAiPrefetchEligible(settings, {
          loaded: youtubeCues !== null,
        })
      ) {
        return;
      }

      const generation = prefetchGeneration;
      prefetchTimer = window.setTimeout(() => {
        prefetchTimer = null;
        if (
          generation !== prefetchGeneration ||
          settings === null ||
          !pageSubtitleAiPrefetchEligible(settings, {
            loaded: youtubeCues !== null,
          }) ||
          segments === null
        ) {
          return;
        }
        prefetchQueueToken += 1;
        prefetchQueue = pageSubtitleAiPrefetchTargets(
          nextAiContextTargets(
            segments,
            segment.id,
            PAGE_SUBTITLE_AI_BATCH_MAX,
          ),
          segments,
          // A loaded native track covers some upcoming sentences; do not warm
          // AI for those. A tlang or failed track has no native coverage.
          youtubeCuesTranslated === false ? youtubeCues : null,
        );
        void runAiPrefetchQueue(generation);
      }, AI_PREFETCH_DELAY_MS);
    };

    const finishTranslation = async (
      segment: Segment,
      key: string,
      token: number,
    ): Promise<void> => {
      // A prefetch may have warmed this exact row during the seek debounce.
      // Re-check before spending another provider request.
      const ready = translationCache.get(key);
      if (ready !== undefined) {
        if (
          token === translationToken &&
          activeId === segment.id &&
          loadedVideoId !== null &&
          currentVideoId() === loadedVideoId
        ) {
          translation = ready;
          render();
        }
        return;
      }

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
      clearCueRetry();
      if (settings === null || !settings.translationEnabled) {
        translation = null;
        render();
        return;
      }

      // Start warming the next sentences before the active request settles.
      // The delay clears the 250ms seek debounce, so a quick scrub does not
      // send a chain of unnecessary AI requests.
      scheduleAiPrefetch(segment);

      const key = translationCacheKey(segment);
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

      // Check ads before any reload: a new video under a pre-roll ad has no
      // usable runtime tracks yet, so fetching now would cache "no captions"
      // and require a page reload. The ad ending starts the load instead.
      const ad = isAdShowing();
      if (ad !== adShowing) {
        adShowing = ad;
        if (ad) {
          clearSentence();
        } else if (segments === null) {
          // A load deferred or failed behind the ad gets a clean attempt now.
          nextLoadAt = 0;
        }
      }
      if (ad) {
        return;
      }

      if (videoId !== loadedVideoId && loadingVideoId !== videoId) {
        void reload();
        return;
      }
      if (loadingVideoId === videoId) {
        return;
      }

      if (segments === null) {
        if (Date.now() >= nextLoadAt) {
          void reload();
        } else {
          clearSentence();
        }
        return;
      }

      const video = findVideo();
      if (video === null || !Number.isFinite(video.currentTime)) {
        clearSentence();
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
      } else {
        cancelAiPrefetch();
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
          next.preferVietnameseCaptions ||
        previous.preferAiOverOnDevice !== next.preferAiOverOnDevice;
      const modeChanged =
        previous === null || previous.practiceMode !== next.practiceMode;

      if (translationChanged) {
        translationToken += 1;
        clearTranslationTimer();
        clearCueRetry();
        translationCache.clear();
        cancelAiPrefetch();
        youtubeCues = null;
        youtubeCuesTranslated = null;
        youtubeCuesFinal = false;
        youtubeCuesJob = null;
        youtubeCuesNextAt = 0;
        cueFailures = 0;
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
      syncHostPlacement();

      if (currentVideoId() !== loadedVideoId) {
        nextLoadAt = 0;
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
