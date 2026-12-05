/**
 * Pure recorder helpers (design spec §8).
 *
 * The side panel owns `MediaRecorder`, microphone permissions and object URLs;
 * this module keeps the decisions testable without Chrome or a DOM:
 *   - §8.2 constraints and the §8.3 recorder settings;
 *   - mime negotiation, auto-stop cap and the wall-clock take duration;
 *   - the Vietnamese duration signal and the permission/deep-link rules;
 *   - the recorder stage machine (permission -> pause -> arming -> recording
 *     -> saving), so the hook only performs the effects.
 *
 * Recording starts as soon as `MediaRecorder.onstart` fires; the video must
 * already be paused (plus a short settle), so repeat-after never captures
 * speaker bleed and no countdown delay is added.
 */

import type {
  MicPermissionFailureReason,
  MicPermissionMessage,
} from './messages';

export type { MicPermissionMessage };

export const MIC_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: 1,
  sampleRate: 48_000,
};

export const RECORDER_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
] as const;

export const RECORDER_AUDIO_BITS_PER_SECOND = 128_000;
export const RECORDER_CHUNK_MS = 1000;

/** Wait for the video's paused state, then this settle before recording. */
export const PAUSE_SETTLE_MS = 150;
export const PAUSE_WAIT_TIMEOUT_MS = 3000;
export const PAUSE_POLL_MS = 100;

export const AUTO_STOP_MIN_MS = 6000;
export const AUTO_STOP_MAX_MS = 15_000;
export const AUTO_STOP_PADDING_MS = 2000;

export const RECORDER_START_TIMEOUT_MS = 2500;
export const MAX_TAKES = 2;

/** Original -> take -> original spacing for "Nghe cặp". */
export const ABA_GAP_MS = 400;

/** Longest time to leave the mic-permission page open before giving up. */
export const MIC_PROMPT_TIMEOUT_MS = 120_000;

/**
 * A real permission prompt needs human reading time; a `getUserMedia`
 * rejection under this threshold means Chrome never showed one. v1.24 uses
 * this to tell a page policy block from a learner's denial in the in-page
 * iframe when the Permissions-Policy API is unavailable.
 */
export const MIC_IMMEDIATE_REJECTION_MS = 250;

/** Takes within this window of the riff length read as "gần bằng". */
export const DURATION_CLOSE_MS = 300;

export type MicPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';
export type MicErrorKind = MicPermissionFailureReason;

/** v1.24: an in-page iframe adds the page-policy block to the mic failures. */
export type MicFailureKind = MicErrorKind | 'policy-blocked';

/**
 * One `getUserMedia` rejection plus the context that separates a page policy
 * block from a learner denial. Pure inputs so Vitest covers the decision
 * without Chrome or a DOM (v1.24, issue #88).
 */
export type MicFailureContext = {
  errorName: string | null | undefined;
  /**
   * `document.permissionsPolicy.allowsFeature('microphone')` (or the legacy
   * `featurePolicy`), `null` when neither API exists.
   */
  microphoneAllowed: boolean | null;
  /** `navigator.permissions.query` state at failure; `unknown` if unread. */
  permissionState?: MicPermissionState;
  /** Time from the `getUserMedia` call to its rejection, in milliseconds. */
  elapsedMs?: number | null;
};

export type Take = {
  id: number;
  blob: Blob;
  url: string;
  durationMs: number;
};

export type DurationSignal = {
  direction: 'longer' | 'shorter' | 'close';
  deltaMs: number;
  text: string;
};

function isFiniteNumber(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value);
}

function formatSecondsVi(ms: number): string {
  return (Math.abs(ms) / 1000).toFixed(1).replace('.', ',');
}

/** §8.3: Opus in WebM first, plain WebM second, otherwise the browser default. */
export function pickRecorderMime(isSupported: (mime: string) => boolean): string {
  for (const mime of RECORDER_MIME_CANDIDATES) {
    if (isSupported(mime)) {
      return mime;
    }
  }
  return '';
}

/** §8.3: `min(15s, max(6s, segmentDuration + 2s))`. */
export function autoStopMs(segmentDurationMs: number): number {
  if (!isFiniteNumber(segmentDurationMs) || segmentDurationMs <= 0) {
    return AUTO_STOP_MIN_MS;
  }
  return Math.min(
    AUTO_STOP_MAX_MS,
    Math.max(AUTO_STOP_MIN_MS, Math.round(segmentDurationMs + AUTO_STOP_PADDING_MS)),
  );
}

/** Wall-clock recording time; malformed clocks collapse to zero. */
export function recordedDurationMs(startedAtMs: number, stoppedAtMs: number): number {
  if (!isFiniteNumber(startedAtMs) || !isFiniteNumber(stoppedAtMs)) {
    return 0;
  }
  return Math.max(0, Math.round(stoppedAtMs - startedAtMs));
}

/**
 * Duration is a signal, not a score: compare the take with the riff and say
 * how much longer/shorter it was. Missing values read as "gần bằng".
 */
export function compareTakeDuration(
  takeMs: number,
  riffMs: number,
): DurationSignal {
  if (!isFiniteNumber(takeMs) || !isFiniteNumber(riffMs)) {
    return { direction: 'close', deltaMs: 0, text: 'Bạn nói gần bằng bản gốc.' };
  }

  const signedDeltaMs = Math.round(takeMs - riffMs);
  const deltaMs = Math.abs(signedDeltaMs);
  if (deltaMs <= DURATION_CLOSE_MS) {
    return { direction: 'close', deltaMs, text: 'Bạn nói gần bằng bản gốc.' };
  }

  if (signedDeltaMs > 0) {
    return {
      direction: 'longer',
      deltaMs,
      text: `Bạn nói dài hơn ${formatSecondsVi(deltaMs)} giây.`,
    };
  }

  return {
    direction: 'shorter',
    deltaMs,
    text: `Bạn nói ngắn hơn ${formatSecondsVi(deltaMs)} giây.`,
  };
}

/** §8.1: permission failures need different recovery paths. */
export function classifyMicError(
  error: { name?: string } | null | undefined,
): MicErrorKind {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'not-found';
    default:
      return 'failed';
  }
}

function isImmediateRejection(elapsedMs: number | null | undefined): boolean {
  return (
    typeof elapsedMs === 'number' &&
    Number.isFinite(elapsedMs) &&
    elapsedMs >= 0 &&
    elapsedMs <= MIC_IMMEDIATE_REJECTION_MS
  );
}

/**
 * v1.24: a YouTube Permissions-Policy can block the mic in the embedded
 * side-panel iframe even though `allow="microphone"` delegates it. That
 * failure arrives as `NotAllowedError` exactly like a learner's denial, so it
 * needs the page policy plus a prompt-possible signal:
 *
 *   - `allowsFeature('microphone') === false` is the cause, whatever the delay;
 *   - without that API, a rejection too fast for any prompt is the fallback
 *     signal, but only while a prompt was actually possible (`prompt`/`granted`,
 *     never a remembered `denied`) and never when the policy says the mic is
 *     allowed. A slow rejection keeps the existing denial path.
 *
 * Hardware and unknown errors keep their old classification.
 */
export function classifyMicFailure(
  context: MicFailureContext,
): MicFailureKind {
  const kind = classifyMicError({ name: context.errorName ?? undefined });
  if (kind !== 'denied') {
    return kind;
  }

  if (context.microphoneAllowed === false) {
    return 'policy-blocked';
  }

  const promptPossible =
    context.permissionState === 'prompt' ||
    context.permissionState === 'granted';
  if (
    context.microphoneAllowed === null &&
    promptPossible &&
    isImmediateRejection(context.elapsedMs)
  ) {
    return 'policy-blocked';
  }

  return 'denied';
}

export function micPermissionFromState(state: string): MicPermissionState {
  if (state === 'granted' || state === 'denied' || state === 'prompt') {
    return state;
  }
  return 'unknown';
}

/** `chrome://settings/content/siteDetails?site=chrome-extension://<id>/`. */
export function siteSettingsUrl(extensionId: string): string {
  return `chrome://settings/content/siteDetails?site=${encodeURIComponent(
    `chrome-extension://${extensionId}/`,
  )}`;
}

/**
 * Messages from `mic-permission.html` to the side panel. Both are broadcast
 * with `chrome.runtime.sendMessage`; the background ignores them as commands.
 */
export function readMicPermissionMessage(
  value: unknown,
): MicPermissionMessage | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const type = (value as { type?: unknown }).type;
  if (type === 'MIC_PERMISSION_GRANTED') {
    return { type };
  }
  if (type !== 'MIC_PERMISSION_DENIED') {
    return null;
  }
  const reason = (value as { reason?: unknown }).reason;
  return {
    type,
    reason:
      reason === 'denied' || reason === 'not-found' || reason === 'failed'
        ? reason
        : 'failed',
  };
}

// ---------------------------------------------------------------------------
// Recorder lifecycle helpers
// ---------------------------------------------------------------------------

/** The `MediaRecorder` slice the cancellation helpers touch. */
export type RecorderHandle = {
  state: string;
  stop: () => void;
  addEventListener: (
    type: 'start',
    listener: () => void,
    options?: { once?: boolean },
  ) => void;
};

/**
 * Stop a recorder that may still be arming. `MediaRecorder.start()` is
 * asynchronous: a recorder whose `start` event has not fired yet reports
 * `inactive`, so stopping it now would be a no-op and it would keep the mic
 * live. Attach a one-shot `start` listener to stop it the moment it starts.
 */
export function stopRecorder(recorder: RecorderHandle | null): void {
  if (!recorder) {
    return;
  }

  if (recorder.state !== 'inactive') {
    try {
      recorder.stop();
    } catch {
      // Already stopped.
    }
    return;
  }

  let stopped = false;
  const stopOnStart = () => {
    if (stopped) {
      return;
    }
    stopped = true;
    try {
      recorder.stop();
    } catch {
      // Already stopped.
    }
  };
  recorder.addEventListener('start', stopOnStart, { once: true });
}

/**
 * Keep a chunk only while `active` is the recorder that owns the current run;
 * chunks from a cancelled run must never reach the shared take buffer.
 */
export function collectRecorderChunk(
  active: RecorderHandle | null,
  recorder: RecorderHandle,
  chunks: Blob[],
  chunk: Blob,
): boolean {
  if (active !== recorder || chunk.size === 0) {
    return false;
  }
  chunks.push(chunk);
  return true;
}

// ---------------------------------------------------------------------------
// Take audio settings and A/B/A sequencing
// ---------------------------------------------------------------------------

export type AudioCaptureSettings = {
  sampleRate: number | null;
  channelCount: number | null;
};

/** Read the actual take stream's settings, not the mic page's throwaway one. */
function readAudioCaptureSettings(
  settings: MediaTrackSettings | null | undefined,
): AudioCaptureSettings {
  return {
    sampleRate:
      typeof settings?.sampleRate === 'number' && Number.isFinite(settings.sampleRate)
        ? Math.round(settings.sampleRate)
        : null,
    channelCount:
      typeof settings?.channelCount === 'number' && Number.isFinite(settings.channelCount)
        ? Math.round(settings.channelCount)
        : null,
  };
}

/**
 * The spec asks for mono 48 kHz (design spec §8.2). Chrome may ignore a
 * constraint; the take is still usable, so this is a warning, not an error.
 */
export function audioSettingsWarning(
  settings: MediaTrackSettings | null | undefined,
): string | null {
  const { sampleRate, channelCount } = readAudioCaptureSettings(settings);
  const ignored: string[] = [];

  if (channelCount !== null && channelCount !== 1) {
    ignored.push(`${channelCount} kênh`);
  }
  if (sampleRate !== null && sampleRate !== 48_000) {
    ignored.push(`${sampleRate} Hz`);
  }
  if (ignored.length === 0) {
    return null;
  }

  return `Thiết bị ghi ${ignored.join(' · ')} thay vì mono 48 kHz — vẫn thu được.`;
}

export type AbaStage = 'idle' | 'original' | 'take';

export type AbaSequenceSteps = {
  /** `pass` is 1 for the opening original and 2 for the closing one. */
  playOriginal: (pass: 1 | 2) => Promise<boolean>;
  playTake: () => Promise<boolean>;
  wait: (ms: number) => Promise<void>;
  onStage: (stage: AbaStage) => void;
  onError: (message: string) => void;
  /** True once a newer run (or `cancel`) owns playback. */
  cancelled: () => boolean;
};

/**
 * "Nghe cặp" order: original → gap → take → gap → original. The caller owns
 * the players; this keeps the sequence (and its cancellation checks) testable.
 */
export async function runAbaSequence(
  steps: AbaSequenceSteps,
): Promise<boolean> {
  steps.onStage('original');
  if (!(await steps.playOriginal(1))) {
    if (!steps.cancelled()) {
      steps.onError('Bản gốc chưa phát xong — thử lại.');
    }
    return false;
  }

  await steps.wait(ABA_GAP_MS);
  if (steps.cancelled()) {
    return false;
  }

  steps.onStage('take');
  if (!(await steps.playTake())) {
    if (!steps.cancelled()) {
      steps.onError(
        'Không phát được bản của bạn — bấm Nghe lần lượt để thử lại.',
      );
    }
    return false;
  }

  await steps.wait(ABA_GAP_MS);
  if (steps.cancelled()) {
    return false;
  }

  steps.onStage('original');
  if (!(await steps.playOriginal(2))) {
    if (!steps.cancelled()) {
      steps.onError('Bản gốc chưa phát xong — thử lại.');
    }
    return false;
  }

  return true;
}

// ---------------------------------------------------------------------------
// Recorder stage machine
// ---------------------------------------------------------------------------

export type RecorderStage =
  | 'idle'
  | 'permission'
  | 'waiting-pause'
  | 'arming'
  | 'recording'
  | 'saving';

export type RecorderError =
  | 'mic-denied'
  | 'mic-not-found'
  | 'mic-failed'
  /** The embedding page's Permissions-Policy blocks the mic in the iframe. */
  | 'mic-policy-blocked'
  | 'pause-timeout'
  | 'start-failed'
  | 'no-video';

export type RecorderState = {
  stage: RecorderStage;
  error: RecorderError | null;
};

export type RecorderEvent =
  | { type: 'REQUEST_PERMISSION' }
  | { type: 'PERMISSION_GRANTED' }
  | { type: 'MIC_DENIED'; error?: MicErrorKind }
  | { type: 'MIC_POLICY_BLOCKED' }
  | { type: 'PAUSE_CONFIRMED' }
  | { type: 'RECORDER_STARTED' }
  | { type: 'STOP_REQUESTED' }
  | { type: 'TAKE_SAVED' }
  | { type: 'CANCEL' }
  | { type: 'CLEAR_ERROR' }
  | { type: 'FAILED'; error: RecorderError }
  | { type: 'RESET' };

export function createRecorderState(): RecorderState {
  return { stage: 'idle', error: null };
}

function deniedError(kind: MicErrorKind | undefined): RecorderError {
  switch (kind) {
    case 'not-found':
      return 'mic-not-found';
    case 'failed':
      return 'mic-failed';
    default:
      return 'mic-denied';
  }
}

/**
 * Reduces one recorder event. Invalid/out-of-order events return the same
 * object so the hook can dispatch optimistically.
 */
export function recorderReduce(
  state: RecorderState,
  event: RecorderEvent,
): RecorderState {
  switch (event.type) {
    case 'REQUEST_PERMISSION':
      return state.stage === 'idle'
        ? { stage: 'permission', error: null }
        : state;

    case 'PERMISSION_GRANTED':
      return state.stage === 'permission'
        ? { stage: 'waiting-pause', error: null }
        : state;

    case 'MIC_DENIED':
      return state.stage === 'saving'
        ? state
        : {
            stage: 'idle',
            error: deniedError(event.error),
          };

    case 'MIC_POLICY_BLOCKED':
      return state.stage === 'saving'
        ? state
        : { stage: 'idle', error: 'mic-policy-blocked' };

    case 'PAUSE_CONFIRMED':
      return state.stage === 'waiting-pause'
        ? { stage: 'arming', error: null }
        : state;

    case 'RECORDER_STARTED':
      return state.stage === 'arming'
        ? { stage: 'recording', error: null }
        : state;

    case 'STOP_REQUESTED':
      return state.stage === 'recording'
        ? { stage: 'saving', error: null }
        : state;

    case 'TAKE_SAVED':
      return state.stage === 'saving' ? createRecorderState() : state;

    case 'CANCEL':
    case 'RESET':
      return createRecorderState();

    case 'CLEAR_ERROR':
      return state.error === null ? state : { ...state, error: null };

    case 'FAILED':
      return { stage: 'idle', error: event.error };
  }
}

/** True while the recorder owns the microphone or the saved take. */
export function isRecorderActive(stage: RecorderStage): boolean {
  return stage !== 'idle';
}

/** True from the permission prompt through arming, before capture starts. */
export function isRecorderPreparing(stage: RecorderStage): boolean {
  return (
    stage === 'permission' ||
    stage === 'waiting-pause' ||
    stage === 'arming'
  );
}

/** True while audio is being captured. */
export function isRecorderCapturing(stage: RecorderStage): boolean {
  return stage === 'recording';
}

export function recorderErrorMessage(error: RecorderError): string {
  switch (error) {
    case 'mic-denied':
      return 'Micro đang bị chặn. Mở cài đặt để cấp quyền rồi bấm Nói lại.';
    case 'mic-not-found':
      return 'Không tìm thấy micro. Kiểm tra thiết bị rồi bấm Nói lại hoặc Nghe mẫu để thử lại.';
    case 'mic-failed':
      return 'Không mở được micro. Bấm Nói lại hoặc Nghe mẫu để thử lại.';
    case 'mic-policy-blocked':
      return 'YouTube chặn micro trong panel nhúng. Ghi trong side panel Chrome để tiếp tục.';
    case 'pause-timeout':
      return 'Không dừng được video trước khi thu — bấm Nói lại để thử lại.';
    case 'start-failed':
      return 'Không khởi động được bản ghi — bấm Nói lại để thử lại.';
    case 'no-video':
      return 'Không tìm thấy video để thu.';
  }
}
