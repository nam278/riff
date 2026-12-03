/**
 * Isolated-world content script: the only context that drives YouTube's
 * `<video>` element. It owns the loop, reports state/events, and fetches srv3
 * captions same-origin with the runtime PoToken relayed by the MAIN-world
 * script (`youtube-main.content.ts`).
 *
 * Design spec §4, §6, §7, §12.2. No UI and no storage: the side panel owns
 * those. Every command re-queries `#movie_player video`; the element is never
 * cached across navigation because YouTube replaces it.
 */

import {
  MAX_RATE,
  MIN_RATE,
  clampLoopEndMs,
  createLoopState,
  loopSetRate,
  loopStop,
  loopTick,
  type LoopAction,
  type LoopState,
  type LoopStopReason,
  type ResolvedLoopConfig,
} from '../lib/loop';
import type { ContentVideoState, LoopEvent, Msg } from '../lib/messages';
import {
  createPlayerDataRequest,
  readPlayerDataReply,
  type PlayerData,
} from '../lib/player-relay';
import {
  canReusePlayerLiveCache,
  hasAdStateClass,
  isLiveDuration,
  isVisibleVideoLayout,
  pickLargestVisibleVideo,
  type PlayerLiveCache,
  type VideoLayout,
  type VideoLayoutCandidate,
} from '../lib/youtube-dom';
import { parseYouTubeUrl } from '../lib/youtube';
import { fetchTranscript } from './content/transcript';

const PLAYER_SELECTOR = '#movie_player';

/** Fallback for SPA navigation; `yt-navigate-finish` covers the normal path. */
const SPA_POLL_MS = 1000;
const MAIN_REPLY_TIMEOUT_MS = 800;
const SEEK_FALLBACK_MS = 200;
const SEEK_TIMEOUT_MS = 2000;

type CommandResponse = { ok: true } | { ok: false; error: string };

type PendingPlay = {
  video: HTMLVideoElement;
  startedAtMs: number;
  seeked: boolean;
};

/**
 * Snapshot taken when an ad interrupts an active loop. The design spec (§7.3,
 * §12.2) requires the loop to pause for the ad and then seek back to the riff
 * start and resume on its own.
 */
type PendingAdResume = {
  config: ResolvedLoopConfig;
  videoId: string | null;
};

let loopState: LoopState | null = null;
let loopGeneration = 0;
let rafId: number | null = null;
let lastFrameAtMs = 0;
let pendingPlay: PendingPlay | null = null;
let pendingAdResume: PendingAdResume | null = null;
let adObserver: MutationObserver | null = null;
let announcedPhase: LoopState['phase'] | null = null;
let announcedRepeatIndex = 0;
let lastKnownVideoId: string | null = null;
let playerLiveCache: PlayerLiveCache | null = null;
let requestCounter = 0;
const pendingMainRequests = new Map<
  string,
  { resolve: (data: PlayerData | null) => void; timeoutId: number }
>();

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  runAt: 'document_start',
  main() {
    lastKnownVideoId = readCurrentVideoId();

    window.addEventListener('message', handleMainMessage);
    chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('ratechange', handleRateChange, true);
    document.addEventListener('ended', handleEnded, true);
    window.addEventListener('yt-navigate-finish', handleNavigate);
    document.addEventListener('yt-navigate-finish', handleNavigate);
    document.addEventListener('yt-page-data-updated', handleNavigate);
    window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkVideoIdentity();
      }
    }, SPA_POLL_MS);
  },
});

// ---------------------------------------------------------------------------
// Message routing
// ---------------------------------------------------------------------------

function handleRuntimeMessage(
  message: unknown,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
): boolean | undefined {
  const msg = readMessage(message);
  if (!msg) {
    return undefined;
  }

  switch (msg.type) {
    case 'GET_VIDEO_STATE':
      void readVideoState().then(sendResponse);
      return true;

    case 'FETCH_TRANSCRIPT': {
      const videoId =
        typeof (msg as { videoId?: unknown }).videoId === 'string'
          ? (msg as { videoId: string }).videoId
          : '';
      const translateTo =
        (msg as { translateTo?: unknown }).translateTo === 'vi'
          ? 'vi'
          : undefined;
      const preferNativeVi =
        (msg as { preferNativeVi?: unknown }).preferNativeVi === true;
      void fetchTranscript(
        videoId,
        {
          findVideo,
          requestPlayerData,
          readCurrentVideoId,
          getDocumentTitle: () => document.title,
        },
        { ...(translateTo ? { translateTo } : {}), preferNativeVi },
      ).then(
        sendResponse,
        () => sendResponse({ ok: false, reason: 'fetch-failed' }),
      );
      return true;
    }

    case 'PLAY_RIFF':
      sendResponse(startLoop(msg));
      return undefined;

    case 'STOP':
      stopFromMessage();
      sendResponse({ ok: true } satisfies CommandResponse);
      return undefined;

    case 'SET_RATE':
      sendResponse(
        setRate((msg as { rate?: unknown }).rate),
      );
      return undefined;

    case 'SEEK_TO':
      void seekTo(msg).then(sendResponse);
      return true;

    default:
      return undefined;
  }
}

function readMessage(value: unknown): Msg | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  switch ((value as { type?: unknown }).type) {
    case 'GET_VIDEO_STATE':
    case 'PLAY_RIFF':
    case 'STOP':
    case 'SET_RATE':
    case 'SEEK_TO':
    case 'FETCH_TRANSCRIPT':
      return value as Msg;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Player data (MAIN world relay)
// ---------------------------------------------------------------------------

function handleMainMessage(event: MessageEvent): void {
  if (event.source !== window) {
    return;
  }

  const data = event.data as { requestId?: unknown } | null;
  if (
    !data ||
    typeof data !== 'object' ||
    typeof data.requestId !== 'string'
  ) {
    return;
  }

  // Validate the envelope before consuming a pending request, so a spoofed
  // message cannot resolve it with `null`.
  const playerData = readPlayerDataReply(data);
  if (!playerData) {
    return;
  }

  const pending = pendingMainRequests.get(data.requestId);
  if (!pending) {
    return;
  }

  playerLiveCache = {
    videoId: playerData.videoId,
    isLive: playerData.isLive,
    checkedAt: Date.now(),
  };
  pendingMainRequests.delete(data.requestId);
  window.clearTimeout(pending.timeoutId);
  pending.resolve(playerData);
}

function requestPlayerData(
  timeoutMs = MAIN_REPLY_TIMEOUT_MS,
): Promise<PlayerData | null> {
  const requestId = `riff-${Date.now()}-${++requestCounter}`;

  return new Promise((resolve) => {
    const timeoutId = window.setTimeout(() => {
      pendingMainRequests.delete(requestId);
      resolve(null);
    }, timeoutMs);
    pendingMainRequests.set(requestId, { resolve, timeoutId });

    try {
      window.postMessage(
        createPlayerDataRequest(requestId),
        window.location.origin,
      );
    } catch {
      window.clearTimeout(timeoutId);
      pendingMainRequests.delete(requestId);
      resolve(null);
    }
  });
}

// ---------------------------------------------------------------------------
// Video state
// ---------------------------------------------------------------------------

async function readVideoState(): Promise<ContentVideoState> {
  const video = findVideo();
  const liveByDuration = isLiveVideo(video);
  const isLive = liveByDuration || (video ? await readPlayerIsLive() : false);

  return {
    videoId: readCurrentVideoId(),
    currentTime:
      video && Number.isFinite(video.currentTime) ? video.currentTime : 0,
    duration: video && Number.isFinite(video.duration) ? video.duration : 0,
    paused: video ? video.paused : true,
    hasVideo: Boolean(video),
    isLive,
    isAd: isAdShowing(),
    tabVisible: document.visibilityState === 'visible',
  };
}

/**
 * Live streams with a DVR window report a finite duration, so the media
 * element alone is not enough. `getVideoData().isLive` covers those; cache the
 * relay reply per video so the 1s poll does not ask MAIN every second.
 */
async function readPlayerIsLive(): Promise<boolean> {
  const videoId = readCurrentVideoId();
  if (
    canReusePlayerLiveCache(playerLiveCache, videoId, Date.now())
  ) {
    return playerLiveCache?.isLive ?? false;
  }

  const data = await requestPlayerData();
  if (data && data.videoId === videoId) {
    playerLiveCache = {
      videoId,
      isLive: data.isLive,
      checkedAt: Date.now(),
    };
    return data.isLive;
  }
  return false;
}

/**
 * `#movie_player video` first (design spec §7.3). The fallback is the largest
 * *visible* `<video>` by viewport area — never a bare `querySelector('video')`
 * that could hit an ad, mini-player, or hover preview. No candidate means
 * "no video" and the panel shows the unsupported state.
 */
function findVideo(): HTMLVideoElement | null {
  const player = document.querySelector(PLAYER_SELECTOR);
  const primary = player?.querySelector('video');

  if (primary instanceof HTMLVideoElement) {
    if (isVisibleVideoLayout(readVideoLayout(primary))) {
      return primary;
    }
  }

  const candidates: VideoLayoutCandidate<HTMLVideoElement>[] = [];
  for (const video of document.querySelectorAll('video')) {
    if (!(video instanceof HTMLVideoElement) || video === primary) {
      continue;
    }
    candidates.push({ video, ...readVideoLayout(video) });
  }

  return pickLargestVisibleVideo(candidates)?.video ?? null;
}

function readVideoLayout(video: HTMLVideoElement): VideoLayout {
  const rect = video.getBoundingClientRect();
  const style = window.getComputedStyle(video);

  return {
    width: rect.width,
    height: rect.height,
    intersectsViewport:
      rect.right > 0 &&
      rect.bottom > 0 &&
      rect.left < window.innerWidth &&
      rect.top < window.innerHeight,
    display: style.display,
    visibility: style.visibility,
  };
}

function readCurrentVideoId(): string | null {
  return parseYouTubeUrl(location.href)?.videoId ?? null;
}

function isLiveVideo(video: HTMLVideoElement | null): boolean {
  if (!video) {
    return false;
  }
  // `NaN` means metadata has not loaded yet; Infinity is the classic live
  // signal, and `getVideoData().isLive` catches finite-DVR live streams.
  return (
    isLiveDuration(video.duration) ||
    (canReusePlayerLiveCache(
      playerLiveCache,
      readCurrentVideoId(),
      Date.now(),
    ) &&
      playerLiveCache?.isLive === true)
  );
}

function isAdShowing(): boolean {
  // `ad-showing` / `ad-interrupting` are the documented state-class exception.
  const player = document.querySelector(PLAYER_SELECTOR);
  return Boolean(player && hasAdStateClass(player.classList));
}

// ---------------------------------------------------------------------------
// Loop controller
// ---------------------------------------------------------------------------

/**
 * Xem mode seeks without starting a riff loop. A stale loop is stopped first
 * so its pause/safety logic cannot fire at the new position; the video is not
 * paused unless the loop already paused it.
 */
async function seekTo(
  request: Extract<Msg, { type: 'SEEK_TO' }>,
): Promise<CommandResponse> {
  if (document.hidden) {
    return { ok: false, error: 'hidden' };
  }

  const video = findVideo();
  if (!video) {
    return { ok: false, error: 'no-video' };
  }
  if (isLiveVideo(video)) {
    return { ok: false, error: 'live-unsupported' };
  }
  if (isAdShowing()) {
    return { ok: false, error: 'ad' };
  }
  if (!Number.isFinite(request.timeMs) || request.timeMs < 0) {
    return { ok: false, error: 'invalid-seek' };
  }

  const durationMs = Number.isFinite(video.duration)
    ? video.duration * 1000
    : null;
  const targetMs = Math.max(
    0,
    clampLoopEndMs(Math.round(request.timeMs), durationMs),
  );

  cancelAdResume();
  if (loopState) {
    stopLoop('user', { pauseVideo: false });
  } else {
    cancelLoop();
  }

  try {
    video.currentTime = targetMs / 1000;
  } catch {
    return { ok: false, error: 'invalid-seek' };
  }

  if (request.play === false) {
    return { ok: true };
  }

  try {
    await video.play();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      return { ok: false, error: 'autoplay-blocked' };
    }
    return { ok: false, error: 'play-failed' };
  }
  return { ok: true };
}

function startLoop(
  request: Extract<Msg, { type: 'PLAY_RIFF' }>,
): CommandResponse {
  if (document.hidden) {
    return { ok: false, error: 'hidden' };
  }

  const video = findVideo();
  if (!video) {
    return { ok: false, error: 'no-video' };
  }
  if (isLiveVideo(video)) {
    return { ok: false, error: 'live-unsupported' };
  }
  if (isAdShowing()) {
    return { ok: false, error: 'ad' };
  }

  const durationMs = Number.isFinite(video.duration)
    ? video.duration * 1000
    : null;
  const endMs = clampLoopEndMs(request.endMs, durationMs);
  if (endMs <= request.startMs) {
    // Clamping can collapse a riff whose start is at/after the media end.
    return { ok: false, error: 'invalid-riff' };
  }

  let state: LoopState;
  try {
    state = createLoopState({
      startMs: request.startMs,
      endMs,
      rate: request.rate,
      repeats: request.repeats,
      gapMs: request.gapMs,
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'invalid-riff',
    };
  }

  cancelAdResume();
  cancelLoop();
  loopState = state;
  applyRate(video, state.config.rate);
  rafId = window.requestAnimationFrame(tick);
  return { ok: true };
}

function tick(timestamp: number): void {
  rafId = null;

  const state = loopState;
  if (!state || state.phase === 'idle' || state.phase === 'done') {
    return;
  }

  const video = findVideo();
  if (!video) {
    stopLoop('video-changed');
    return;
  }
  if (isAdShowing()) {
    suspendLoopForAd();
    return;
  }

  const frameMs = lastFrameAtMs > 0 ? timestamp - lastFrameAtMs : undefined;
  lastFrameAtMs = timestamp;
  applyRate(video, state.config.rate);

  if (pendingPlay) {
    const elapsed = timestamp - pendingPlay.startedAtMs;
    if (pendingPlay.video !== video) {
      pendingPlay = null;
      stopLoop('video-changed');
      return;
    }

    const ready =
      !video.seeking && (pendingPlay.seeked || elapsed >= SEEK_FALLBACK_MS);
    if (ready) {
      const target = pendingPlay;
      pendingPlay = null;
      playVideo(target.video);
    } else if (elapsed >= SEEK_TIMEOUT_MS) {
      // A stuck seek must not hang the loop forever; try from wherever it is.
      pendingPlay = null;
      playVideo(video);
    }

    scheduleTick();
    return;
  }

  if (video.seeking) {
    scheduleTick();
    return;
  }

  const result = loopTick(state, timestamp, video.currentTime * 1000, {
    frameMs,
  });
  loopState = result.state;
  executeActions(result.actions, video);
  announcePhase(result.state);

  if (result.state.phase === 'done') {
    return;
  }

  scheduleTick();
}

function scheduleTick(): void {
  if (rafId === null) {
    rafId = window.requestAnimationFrame(tick);
  }
}

function executeActions(
  actions: readonly LoopAction[],
  video: HTMLVideoElement,
): void {
  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index];
    if (!action) {
      continue;
    }

    switch (action.type) {
      case 'pause':
        video.pause();
        break;

      case 'seek':
        // Only the reducer's start actions are followed by `play`; the seeks
        // that open a gap or finish the loop must not arm playback.
        seekVideo(video, action.toMs, actions[index + 1]?.type === 'play');
        break;

      case 'play':
        if (!pendingPlay) {
          playVideo(video);
        }
        break;

      case 'gap':
      case 'done':
        break;
    }
  }
}

function seekVideo(
  video: HTMLVideoElement,
  toMs: number,
  waitForPlayback: boolean,
): void {
  pendingPlay = null;

  try {
    video.pause();
    video.currentTime = Math.max(0, toMs) / 1000;
  } catch {
    // Unseekable media: the next tick either recovers or stops the loop.
  }

  if (!waitForPlayback) {
    return;
  }

  const pending: PendingPlay = {
    video,
    startedAtMs: performance.now(),
    seeked: false,
  };
  pendingPlay = pending;
  video.addEventListener(
    'seeked',
    () => {
      if (pendingPlay === pending) {
        pendingPlay = { ...pending, seeked: true };
      }
    },
    { once: true },
  );
}

function playVideo(video: HTMLVideoElement): void {
  const state = loopState;
  if (!state || state.phase !== 'playing') {
    return;
  }

  const generation = loopGeneration;
  applyRate(video, state.config.rate);

  let attempt: Promise<void>;
  try {
    attempt = video.play();
  } catch (error) {
    handlePlayFailure(error, generation);
    return;
  }

  void attempt.catch((error: unknown) =>
    handlePlayFailure(error, generation),
  );
}

function handlePlayFailure(error: unknown, generation: number): void {
  // A newer loop (or a stop) owns the video now; its promise won the race.
  if (generation !== loopGeneration || !loopState) {
    return;
  }

  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    stopLoop('autoplay-blocked');
    return;
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    // Interrupted by our own pause/stop; nothing to do.
    return;
  }

  console.warn('Riff: video.play() failed', error);
  stopLoop('user');
}

function stopFromMessage(): void {
  // A user STOP during an ad also cancels the automatic resume.
  cancelAdResume();
  const state = loopState;
  if (!state || state.phase === 'idle' || state.phase === 'done') {
    cancelLoop();
    if (!isAdShowing()) {
      findVideo()?.pause();
    }
    return;
  }

  const result = loopStop(state, 'user');
  loopState = result.state;
  findVideo()?.pause();
  cancelLoop();
  postLoopEvent({
    type: 'LOOP_STOPPED',
    reason: result.state.stopReason ?? 'user',
  });
}

function stopLoop(
  reason: LoopStopReason,
  options: { pauseVideo?: boolean } = {},
): void {
  const state = loopState;
  if (!state) {
    return;
  }

  if (state.phase === 'idle' || state.phase === 'done') {
    cancelLoop();
    return;
  }

  const result = loopStop(state, reason);
  loopState = result.state;
  if (options.pauseVideo !== false) {
    for (const action of result.actions) {
      if (action.type === 'pause') {
        findVideo()?.pause();
      }
    }
  }

  const stoppedReason = result.state.stopReason ?? reason;
  cancelLoop();
  postLoopEvent({ type: 'LOOP_STOPPED', reason: stoppedReason });
}

function cancelLoop(): void {
  loopGeneration += 1;
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  loopState = null;
  pendingPlay = null;
  lastFrameAtMs = 0;
  announcedPhase = null;
  announcedRepeatIndex = 0;
}

function announcePhase(state: LoopState): void {
  const phase = state.phase;
  if (phase === 'idle') {
    return;
  }

  if (phase === 'playing') {
    if (
      announcedPhase === 'playing' &&
      announcedRepeatIndex === state.repeatIndex
    ) {
      return;
    }
  } else if (announcedPhase === phase) {
    return;
  }

  announcedPhase = phase;
  announcedRepeatIndex = state.repeatIndex;
  postLoopEvent({
    type: 'LOOP_PHASE',
    phase,
    repeatIndex: state.repeatIndex,
    repeats: state.config.repeats,
  });
}

function setRate(rate: unknown): CommandResponse {
  if (
    typeof rate !== 'number' ||
    !Number.isFinite(rate) ||
    rate < MIN_RATE ||
    rate > MAX_RATE
  ) {
    return { ok: false, error: 'invalid-rate' };
  }

  if (loopState) {
    try {
      loopState = loopSetRate(loopState, rate);
    } catch {
      return { ok: false, error: 'invalid-rate' };
    }
  } else if (pendingAdResume) {
    // Ad pause has no loopState; the resumed loop must use the new rate.
    pendingAdResume = {
      ...pendingAdResume,
      config: { ...pendingAdResume.config, rate },
    };
  }

  applyRate(findVideo(), rate);
  return { ok: true };
}

function applyRate(video: HTMLVideoElement | null, rate: number): void {
  if (!video) {
    return;
  }

  try {
    if (Math.abs(video.playbackRate - rate) > 0.001) {
      video.playbackRate = rate;
    }
  } catch {
    // Browser rejected the rate; the reducer keeps the intended value.
  }
}

function handleRateChange(event: Event): void {
  const state = loopState;
  if (!state || state.phase === 'idle' || state.phase === 'done') {
    return;
  }

  // `ratechange` bubbles from previews/mini-player videos too; only undo a
  // rate change on the video this loop actually drives.
  const video = findVideo();
  if (video && event.target === video) {
    applyRate(video, state.config.rate);
  }
}

// ---------------------------------------------------------------------------
// Guards: visibility, ads, SPA
// ---------------------------------------------------------------------------

function handleVisibilityChange(): void {
  if (!document.hidden) {
    return;
  }
  cancelAdResume();
  const state = loopState;
  if (!state || state.phase === 'idle' || state.phase === 'done') {
    return;
  }

  findVideo()?.pause();
  stopLoop('hidden');
}

/**
 * The media ran out before the loop threshold could fire (e.g. a riff end
 * clamped to the duration). Stop instead of spinning past the end.
 */
function handleEnded(event: Event): void {
  const state = loopState;
  if (!state || state.phase === 'idle' || state.phase === 'done') {
    return;
  }

  const video = findVideo();
  if (!video || event.target !== video) {
    return;
  }

  stopLoop('ended');
}

/**
 * Ad interruption (design spec §7.3, §12.2): pause the loop, remember its
 * config, and resume from the riff start once `ad-showing` /
 * `ad-interrupting` clears. The observer exists only while a resume is pending.
 */
function suspendLoopForAd(): void {
  const state = loopState;
  if (!state || state.phase === 'idle' || state.phase === 'done') {
    cancelLoop();
    return;
  }

  const resume: PendingAdResume = {
    config: state.config,
    videoId: readCurrentVideoId(),
  };
  // Never pause the ad's own <video>: a paused ad never finishes, so the
  // ad-showing class would never clear and the resume would never fire.
  stopLoop('ad', { pauseVideo: false });
  armAdResume(resume);
}

function armAdResume(resume: PendingAdResume): void {
  cancelAdResume();
  pendingAdResume = resume;

  const player = document.querySelector(PLAYER_SELECTOR);
  if (!player) {
    pendingAdResume = null;
    return;
  }

  adObserver = new MutationObserver(() => {
    if (!isAdShowing()) {
      resumeAfterAd();
    }
  });
  adObserver.observe(player, { attributes: true, attributeFilter: ['class'] });

  // The ad can end between the stop decision and attaching the observer.
  if (!isAdShowing()) {
    resumeAfterAd();
  }
}

function resumeAfterAd(): void {
  const resume = pendingAdResume;
  if (!resume) {
    return;
  }

  disconnectAdObserver();
  pendingAdResume = null;

  if (loopState || document.hidden) {
    return;
  }
  if (readCurrentVideoId() !== resume.videoId) {
    return;
  }

  const video = findVideo();
  if (!video || isLiveVideo(video)) {
    return;
  }

  try {
    loopState = createLoopState(resume.config);
  } catch {
    return;
  }

  lastFrameAtMs = 0;
  applyRate(video, loopState.config.rate);
  rafId = window.requestAnimationFrame(tick);
}

function cancelAdResume(): void {
  disconnectAdObserver();
  pendingAdResume = null;
}

function disconnectAdObserver(): void {
  if (adObserver) {
    adObserver.disconnect();
    adObserver = null;
  }
}

function handleNavigate(): void {
  checkVideoIdentity();
  window.setTimeout(checkVideoIdentity, 250);
}

function checkVideoIdentity(): void {
  const current = readCurrentVideoId();
  if (current === lastKnownVideoId) {
    return;
  }
  lastKnownVideoId = current;
  playerLiveCache = null;
  cancelAdResume();

  const state = loopState;
  if (state && state.phase !== 'idle' && state.phase !== 'done') {
    const result = loopStop(state, 'video-changed');
    loopState = result.state;
    findVideo()?.pause();
    const reason = result.state.stopReason ?? 'video-changed';
    cancelLoop();
    postLoopEvent({ type: 'LOOP_STOPPED', reason });
  } else {
    cancelLoop();
  }

  postLoopEvent({ type: 'VIDEO_CHANGED', videoId: current });
}

// ---------------------------------------------------------------------------
// Events and small helpers
// ---------------------------------------------------------------------------

function postLoopEvent(event: LoopEvent): void {
  try {
    const result = chrome.runtime.sendMessage(event) as Promise<unknown> | undefined;
    if (result && typeof result.catch === 'function') {
      void result.catch(() => {
        // No extension page is listening (panel closed / router not wired yet).
      });
    }
  } catch {
    // Events are best-effort; never break playback because of messaging.
  }
}
