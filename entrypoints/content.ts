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
  createLoopState,
  loopSetRate,
  loopStop,
  loopTick,
  type LoopAction,
  type LoopState,
  type LoopStopReason,
} from '../lib/loop';
import type {
  LoopEvent,
  Msg,
  TranscriptResult,
  VideoState,
} from '../lib/messages';
import {
  PARSER_VERSION,
  buildCaptionFetchUrl,
  classifyAvailability,
  hasCaptionPot,
  normalizeRuntimeCaptionTracks,
  parseTranscriptBody,
  parseYouTubeUrl,
  selectEnglishTrack,
  type CaptionTrack,
  type TrackSelection,
} from '../lib/youtube';

const PLAYER_SELECTOR = '#movie_player';
const MAIN_SOURCE = 'riff-main';
const MAIN_PLAYER_DATA = 'PLAYER_DATA';
const REQUEST_SOURCE = 'riff-content';
const REQUEST_PLAYER_DATA = 'GET_PLAYER_DATA';

const SPA_POLL_MS = 500;
const TRACK_POLL_MS = 250;
const PLAYING_TRACK_WAIT_MS = 5000;
const PAUSED_TRACK_WAIT_MS = 1000;
const MAIN_REPLY_TIMEOUT_MS = 800;
const SEEK_FALLBACK_MS = 200;
const SEEK_TIMEOUT_MS = 2000;

type CommandResponse = { ok: true } | { ok: false; error: string };

type PlayerMetadata = {
  title: string;
  channel: string;
  durationMs: number;
  thumbnailUrl: string;
};

type MainPlayerData = {
  videoId: string | null;
  metadata: PlayerMetadata;
  tracks: CaptionTrack[];
  playabilityStatus: { status?: string; reason?: string } | null;
};

type PendingPlay = {
  video: HTMLVideoElement;
  startedAtMs: number;
  seeked: boolean;
};

let loopState: LoopState | null = null;
let loopGeneration = 0;
let rafId: number | null = null;
let lastFrameAtMs = 0;
let pendingPlay: PendingPlay | null = null;
let announcedPhase: LoopState['phase'] | null = null;
let announcedRepeatIndex = 0;
let lastKnownVideoId: string | null = null;
let requestCounter = 0;
const pendingMainRequests = new Map<
  string,
  { resolve: (data: MainPlayerData | null) => void; timeoutId: number }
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
    window.addEventListener('yt-navigate-finish', handleNavigate);
    document.addEventListener('yt-navigate-finish', handleNavigate);
    document.addEventListener('yt-page-data-updated', handleNavigate);
    window.setInterval(checkVideoIdentity, SPA_POLL_MS);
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
      sendResponse(readVideoState());
      return undefined;

    case 'FETCH_TRANSCRIPT': {
      const videoId =
        typeof (msg as { videoId?: unknown }).videoId === 'string'
          ? (msg as { videoId: string }).videoId
          : '';
      void fetchTranscript(videoId).then(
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

  const data = event.data as {
    source?: unknown;
    type?: unknown;
    requestId?: unknown;
  } | null;
  if (
    !data ||
    typeof data !== 'object' ||
    data.source !== MAIN_SOURCE ||
    data.type !== MAIN_PLAYER_DATA ||
    typeof data.requestId !== 'string'
  ) {
    return;
  }

  const pending = pendingMainRequests.get(data.requestId);
  if (!pending) {
    return;
  }

  pendingMainRequests.delete(data.requestId);
  window.clearTimeout(pending.timeoutId);
  pending.resolve(readMainPlayerData(data));
}

function readMainPlayerData(
  value: Record<string, unknown>,
): MainPlayerData | null {
  const metadata = value.metadata;
  if (!metadata || typeof metadata !== 'object') {
    return null;
  }

  const rawMetadata = metadata as Record<string, unknown>;
  const playability = value.playabilityStatus;
  const rawPlayability =
    playability && typeof playability === 'object'
      ? (playability as Record<string, unknown>)
      : null;

  return {
    videoId: typeof value.videoId === 'string' ? value.videoId : null,
    metadata: {
      title: readString(rawMetadata.title),
      channel: readString(rawMetadata.channel),
      durationMs: readFiniteNumber(rawMetadata.durationMs),
      thumbnailUrl: readString(rawMetadata.thumbnailUrl),
    },
    tracks: normalizeRuntimeCaptionTracks(
      Array.isArray(value.tracks) ? value.tracks : null,
    ),
    playabilityStatus: rawPlayability
      ? {
          status: readString(rawPlayability.status) || undefined,
          reason: readString(rawPlayability.reason) || undefined,
        }
      : null,
  };
}

function requestPlayerData(
  timeoutMs = MAIN_REPLY_TIMEOUT_MS,
): Promise<MainPlayerData | null> {
  const requestId = `riff-${Date.now()}-${++requestCounter}`;

  return new Promise((resolve) => {
    const timeoutId = window.setTimeout(() => {
      pendingMainRequests.delete(requestId);
      resolve(null);
    }, timeoutMs);
    pendingMainRequests.set(requestId, { resolve, timeoutId });

    try {
      window.postMessage(
        {
          source: REQUEST_SOURCE,
          type: REQUEST_PLAYER_DATA,
          requestId,
        },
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

function readVideoState(): VideoState {
  const video = findVideo();

  return {
    videoId: readCurrentVideoId(),
    currentTime:
      video && Number.isFinite(video.currentTime) ? video.currentTime : 0,
    duration: video && Number.isFinite(video.duration) ? video.duration : 0,
    paused: video ? video.paused : true,
    hasVideo: Boolean(video),
    isLive: isLiveVideo(video),
    isAd: isAdShowing(),
  };
}

function findVideo(): HTMLVideoElement | null {
  const player = document.querySelector(PLAYER_SELECTOR);
  // Never cache: YouTube may replace the element. Only fall back to a bare
  // video query when the player container itself is missing (e.g. Shorts).
  const video = player
    ? player.querySelector('video')
    : document.querySelector('video');
  return video instanceof HTMLVideoElement ? video : null;
}

function readCurrentVideoId(): string | null {
  return parseYouTubeUrl(location.href)?.videoId ?? null;
}

function isLiveVideo(video: HTMLVideoElement | null): boolean {
  // `NaN` means metadata has not loaded yet; only live streams report Infinity.
  return video?.duration === Number.POSITIVE_INFINITY;
}

function isAdShowing(): boolean {
  // `ad-showing` / `ad-interrupting` are the documented state-class exception.
  const player = document.querySelector(PLAYER_SELECTOR);
  return Boolean(
    player?.classList.contains('ad-showing') ||
      player?.classList.contains('ad-interrupting'),
  );
}

// ---------------------------------------------------------------------------
// Transcript
// ---------------------------------------------------------------------------

async function fetchTranscript(videoId: string): Promise<TranscriptResult> {
  const video = findVideo();
  if (!video) {
    return { ok: false, reason: 'no-captions' };
  }
  if (isLiveVideo(video)) {
    return { ok: false, reason: 'live-unsupported' };
  }

  const deadline =
    Date.now() + (video.paused ? PAUSED_TRACK_WAIT_MS : PLAYING_TRACK_WAIT_MS);

  while (true) {
    const data = await requestPlayerData();
    const mismatched = Boolean(
      data?.videoId && videoId && data.videoId !== videoId,
    );

    const availability = classifyAvailability({
      isLive: false,
      trackCount: data?.tracks.length ?? 0,
      playabilityStatus: mismatched ? null : data?.playabilityStatus,
    });
    if (availability && availability !== 'no-captions') {
      return { ok: false, reason: availability };
    }

    const selection = mismatched
      ? null
      : selectEnglishTrack(data?.tracks ?? null);

    if (data && selection) {
      // The runtime URL only becomes fetchable once it carries a PoToken.
      // Video paused before first play has no pot; #6 owns the Android fallback.
      if (hasCaptionPot(selection.track.baseUrl)) {
        return fetchTrackTranscript(data, selection, video);
      }
      if (Date.now() >= deadline) {
        return { ok: false, reason: 'empty-track' };
      }
    } else if (Date.now() >= deadline) {
      return {
        ok: false,
        reason: mismatched ? 'fetch-failed' : 'no-captions',
      };
    }

    await delay(TRACK_POLL_MS);
  }
}

async function fetchTrackTranscript(
  data: MainPlayerData,
  selection: TrackSelection,
  video: HTMLVideoElement,
): Promise<TranscriptResult> {
  const url = buildCaptionFetchUrl(selection.track.baseUrl, 'srv3');
  if (!url) {
    return { ok: false, reason: 'fetch-failed' };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    return { ok: false, reason: 'fetch-failed' };
  }

  if (!response.ok) {
    return { ok: false, reason: 'fetch-failed' };
  }

  let body: string;
  try {
    body = await response.text();
  } catch {
    return { ok: false, reason: 'fetch-failed' };
  }

  // HTTP 200 with an empty body is the common PoToken failure, never success.
  if (!body.trim()) {
    return { ok: false, reason: 'empty-track' };
  }

  const parsed = parseTranscriptBody(body);
  if (!parsed.ok) {
    return { ok: false, reason: parsed.reason };
  }
  if (parsed.segments.length === 0) {
    return { ok: false, reason: 'empty-track' };
  }

  const resolvedVideoId = data.videoId ?? readCurrentVideoId() ?? '';
  const durationMs =
    data.metadata.durationMs ||
    Math.round((Number.isFinite(video.duration) ? video.duration : 0) * 1000);

  return {
    ok: true,
    videoId: resolvedVideoId,
    title: data.metadata.title || stripYouTubeTitle(document.title),
    channel: data.metadata.channel,
    durationMs,
    thumbnailUrl:
      data.metadata.thumbnailUrl ||
      (resolvedVideoId
        ? `https://i.ytimg.com/vi/${resolvedVideoId}/hqdefault.jpg`
        : ''),
    track: selection.kind,
    format: parsed.format,
    segments: parsed.segments,
    parserVersion: PARSER_VERSION,
  };
}

// ---------------------------------------------------------------------------
// Loop controller
// ---------------------------------------------------------------------------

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

  let state: LoopState;
  try {
    state = createLoopState({
      startMs: request.startMs,
      endMs: request.endMs,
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
    stopLoop('ad');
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
  const state = loopState;
  if (!state || state.phase === 'idle' || state.phase === 'done') {
    cancelLoop();
    findVideo()?.pause();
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

function stopLoop(reason: LoopStopReason): void {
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
  for (const action of result.actions) {
    if (action.type === 'pause') {
      findVideo()?.pause();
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
  if (event.target instanceof HTMLVideoElement) {
    applyRate(event.target, state.config.rate);
  }
}

// ---------------------------------------------------------------------------
// Guards: visibility, ads, SPA
// ---------------------------------------------------------------------------

function handleVisibilityChange(): void {
  if (!document.hidden) {
    return;
  }
  const state = loopState;
  if (!state || state.phase === 'idle' || state.phase === 'done') {
    return;
  }

  findVideo()?.pause();
  stopLoop('hidden');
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

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function readFiniteNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function stripYouTubeTitle(title: string): string {
  return title.replace(/\s*-\s*YouTube\s*$/i, '').trim();
}
