/**
 * Microphone permission + take recorder (design spec §8).
 *
 * Permission flow (§8.1): the side panel never prompts directly. It queries
 * `navigator.permissions`, and on `prompt` opens `mic-permission.html` once in
 * a normal tab, waiting for either the `MIC_PERMISSION_GRANTED` runtime message
 * or a focus re-query. A tab, not a `windows.create` popup: Chrome 145 closes
 * the popup before the learner can press Allow. Denied stays blocked with a
 * deep link to Chrome site settings.
 *
 * Recording flow (§8.3): stop the loop, poll `GET_VIDEO_STATE` until the video
 * is paused, wait 150ms, start `MediaRecorder` with the Opus/WebM settings, and
 * record immediately — no countdown. After a first grant the panel closes the
 * permission tab, waits for the YouTube tab to be active, then records. Takes
 * live in memory only: the hook keeps at most two Blobs/object URLs and revokes
 * the ones it drops.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  AUTO_STOP_MIN_MS,
  MAX_TAKES,
  MIC_CONSTRAINTS,
  PAUSE_SETTLE_MS,
  RECORDER_AUDIO_BITS_PER_SECOND,
  RECORDER_CHUNK_MS,
  RECORDER_START_TIMEOUT_MS,
  audioSettingsWarning,
  autoStopMs,
  classifyMicError,
  classifyMicFailure,
  collectRecorderChunk,
  createRecorderState,
  isRecorderActive,
  isRecorderCapturing,
  pickRecorderMime,
  recordedDurationMs,
  recorderErrorMessage,
  recorderReduce,
  stopRecorder,
  type MicErrorKind,
  type MicFailureKind,
  type Take,
} from '@/lib/recorder';

import {
  microphoneFeatureAllowed,
  queryMicPermission,
  sleep,
  waitForVideoPaused,
  waitForYouTubeTabActive,
} from './recorder/recorder-browser';
import type {
  RecorderController,
  UseRecorderOptions,
} from './recorder/recorder-types';
import { useMicPermission } from './recorder/use-mic-permission';

export type {
  RecorderController,
  UseRecorderOptions,
} from './recorder/recorder-types';

export function useRecorder(options: UseRecorderOptions): RecorderController {
  const [state, dispatch] = useReducer(recorderReduce, undefined, createRecorderState);
  const [takes, setTakes] = useState<Take[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [autoStop, setAutoStop] = useState(AUTO_STOP_MIN_MS);
  const [audioWarning, setAudioWarning] = useState<string | null>(null);

  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const takesRef = useRef<Take[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false);
  const recordingStartedAtRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const busyRef = useRef(false);
  const runIdRef = useRef(0);
  const takeSeqRef = useRef(0);

  const handlePermissionGranted = useCallback(() => {
    if (stateRef.current.error === 'mic-denied') {
      dispatch({ type: 'CANCEL' });
      optionsRef.current.onDrillEvent({ type: 'MIC_GRANTED' });
    }
  }, []);

  const handlePermissionDenied = useCallback((reason: MicErrorKind) => {
    dispatch({ type: 'MIC_DENIED', error: reason });
    optionsRef.current.onDrillEvent({ type: 'MIC_DENIED' });
  }, []);

  const handlePermissionWaiting = useCallback(() => {
    dispatch({ type: 'REQUEST_PERMISSION' });
  }, []);

  const {
    micPermission,
    requestPermission,
    closePage: closePermissionPage,
    cancelWait: cancelPermissionWait,
    setPermission,
    openSettings,
  } = useMicPermission({
    onGranted: handlePermissionGranted,
    onDenied: handlePermissionDenied,
    onWaiting: handlePermissionWaiting,
  });

  const clearTimers = useCallback(() => {
    for (const timer of timersRef.current) {
      window.clearTimeout(timer);
      window.clearInterval(timer);
    }
    timersRef.current = [];
  }, []);

  const saveTake = useCallback((runId: number) => {
    if (runId !== runIdRef.current) {
      return;
    }
    clearTimers();

    const recorder = recorderRef.current;
    recorderRef.current = null;
    const discard = discardRef.current;
    discardRef.current = false;
    if (discard) {
      chunksRef.current = [];
      recordingStartedAtRef.current = null;
      return;
    }

    if (chunksRef.current.length === 0) {
      dispatch({ type: 'FAILED', error: 'start-failed' });
      optionsRef.current.onRecordingAborted();
      return;
    }

    const blob = new Blob(chunksRef.current, {
      type: recorder?.mimeType || 'audio/webm',
    });
    chunksRef.current = [];
    const startedAt = recordingStartedAtRef.current;
    recordingStartedAtRef.current = null;
    if (startedAt === null || blob.size === 0) {
      dispatch({ type: 'FAILED', error: 'start-failed' });
      optionsRef.current.onRecordingAborted();
      return;
    }

    const take: Take = {
      id: (takeSeqRef.current += 1),
      blob,
      url: URL.createObjectURL(blob),
      durationMs: recordedDurationMs(startedAt, Date.now()),
    };
    const previous = takesRef.current;
    const next = [...previous, take].slice(-MAX_TAKES);
    for (const old of previous) {
      if (!next.includes(old)) {
        URL.revokeObjectURL(old.url);
      }
    }
    takesRef.current = next;
    setTakes(next);

    setElapsedMs(take.durationMs);
    dispatch({ type: 'TAKE_SAVED' });
    optionsRef.current.onDrillEvent({ type: 'TAKE_READY' });
  }, [clearTimers]);

  const ensureStream = useCallback(async (): Promise<MediaStream> => {
    const current = streamRef.current;
    if (current?.getAudioTracks().some((track) => track.readyState === 'live')) {
      return current;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('media-devices-unavailable');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: MIC_CONSTRAINTS,
    });
    streamRef.current = stream;
    return stream;
  }, []);

  const stop = useCallback(() => {
    const stage = stateRef.current.stage;
    const recorder = recorderRef.current;

    /** Abandon the run; stop the recorder now or when a late `start` fires. */
    const discardRun = () => {
      runIdRef.current += 1;
      discardRef.current = true;
      chunksRef.current = [];
      if (recorderRef.current === recorder) {
        recorderRef.current = null;
      }
      stopRecorder(recorder);
    };

    if (stage === 'permission' || stage === 'waiting-pause' || stage === 'arming') {
      cancelPermissionWait();
      discardRun();
      dispatch({ type: 'CANCEL' });
      clearTimers();
      closePermissionPage();
      return;
    }

    if (stage === 'recording') {
      dispatch({ type: 'STOP_REQUESTED' });
      clearTimers();
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          dispatch({ type: 'FAILED', error: 'start-failed' });
        }
      }
      // An already-inactive recorder means `stop()` was requested and its
      // `stop` event will save the take; never discard those chunks here.
    }
  }, [cancelPermissionWait, clearTimers, closePermissionPage]);

  const clearTakes = useCallback(() => {
    for (const take of takesRef.current) {
      URL.revokeObjectURL(take.url);
    }
    takesRef.current = [];
    setTakes([]);
    setElapsedMs(0);
    // Stale recorder/mic errors must not survive a riff/range change.
    dispatch({ type: 'CLEAR_ERROR' });
  }, []);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    clearTimers();
    cancelPermissionWait();
    closePermissionPage();

    const recorder = recorderRef.current;
    recorderRef.current = null;
    discardRef.current = true;
    chunksRef.current = [];
    stopRecorder(recorder);
    recordingStartedAtRef.current = null;
    setAudioWarning(null);
    dispatch({ type: 'RESET' });
    clearTakes();
    setAutoStop(AUTO_STOP_MIN_MS);
  }, [
    cancelPermissionWait,
    clearTakes,
    clearTimers,
    closePermissionPage,
  ]);

  const start = useCallback(async () => {
    if (busyRef.current || isRecorderActive(stateRef.current.stage)) {
      return;
    }
    if (optionsRef.current.disabled) {
      return;
    }

    // v1.24: a page Permissions-Policy blocks the iframe outright. Opening the
    // mic-permission tab cannot fix that, so show the side-panel fallback
    // instead of sending the learner through a dead-end grant flow.
    if (
      optionsRef.current.inPageFrame &&
      microphoneFeatureAllowed() === false
    ) {
      dispatch({ type: 'MIC_POLICY_BLOCKED' });
      optionsRef.current.onDrillEvent({ type: 'MIC_DENIED' });
      return;
    }

    busyRef.current = true;
    const runId = (runIdRef.current += 1);
    clearTimers();
    setElapsedMs(0);
    /** Only a run that opened the permission tab needs the tab-active wait. */
    let permissionPageOpened = false;

    try {
      const permissionResult = await requestPermission();
      if (runId !== runIdRef.current) {
        return;
      }
      if (permissionResult.kind === 'denied') {
        dispatch({ type: 'MIC_DENIED', error: 'denied' });
        optionsRef.current.onDrillEvent({ type: 'MIC_DENIED' });
        return;
      }
      if (permissionResult.kind === 'open-failed') {
        dispatch({ type: 'FAILED', error: 'mic-failed' });
        toast.error('Không mở được trang cấp quyền micro.');
        return;
      }
      if (permissionResult.kind === 'page-denied') {
        // The mic page already reported the reason and the panel rendered it;
        // leave the page open for its settings deep link.
        return;
      }
      if (permissionResult.kind === 'timeout') {
        // A timeout is not a denial: keep the tab open so the learner can
        // still press Allow after reading, then retry from the panel.
        dispatch({ type: 'CANCEL' });
        toast.info('Chưa có quyền micro — bấm Nói lại để thử lại.');
        return;
      }

      permissionPageOpened = permissionResult.pageOpened;
      if (permissionPageOpened) {
        optionsRef.current.onDrillEvent({ type: 'MIC_GRANTED' });
      }

      dispatch({ type: 'REQUEST_PERMISSION' });
      dispatch({ type: 'PERMISSION_GRANTED' });

      let stream: MediaStream;
      const micRequestStartedAt = performance.now();
      try {
        stream = await ensureStream();
      } catch (error) {
        // The side panel keeps the pre-v1.24 classification exactly; only the
        // in-page iframe can be blocked by the embedding page's policy.
        const failure: MicFailureKind = optionsRef.current.inPageFrame
          ? classifyMicFailure({
              errorName: error instanceof Error ? error.name : undefined,
              microphoneAllowed: microphoneFeatureAllowed(),
              permissionState: await queryMicPermission(),
              elapsedMs: performance.now() - micRequestStartedAt,
            })
          : classifyMicError(
              error instanceof Error ? error : { name: undefined },
            );
        if (failure === 'policy-blocked') {
          dispatch({ type: 'MIC_POLICY_BLOCKED' });
          optionsRef.current.onDrillEvent({ type: 'MIC_DENIED' });
          return;
        }
        setPermission(failure === 'denied' ? 'denied' : 'unknown');
        dispatch({ type: 'MIC_DENIED', error: failure });
        optionsRef.current.onDrillEvent({ type: 'MIC_DENIED' });
        toast.error(recorderErrorMessage(failure === 'denied' ? 'mic-denied' : failure === 'not-found' ? 'mic-not-found' : 'mic-failed'));
        return;
      }
      if (runId !== runIdRef.current) {
        return;
      }

      // Read the settings of the stream the take will actually use; the mic
      // page's throwaway stream cannot report what Chrome does for this one.
      const trackSettings = stream.getAudioTracks()[0]?.getSettings() ?? null;
      setAudioWarning(audioSettingsWarning(trackSettings));

      await optionsRef.current.stopVideo();
      if (runId !== runIdRef.current) {
        return;
      }
      const paused = await waitForVideoPaused();
      if (runId !== runIdRef.current) {
        return;
      }
      if (!paused) {
        dispatch({ type: 'FAILED', error: 'pause-timeout' });
        toast.error(recorderErrorMessage('pause-timeout'));
        return;
      }

      // The video is paused; after a first grant, wait for the permission tab
      // to close and the YouTube tab to come forward before the quiet settle,
      // so the learner sees the panel when recording starts. Already-granted
      // runs record without this extra wait.
      if (permissionPageOpened) {
        await waitForYouTubeTabActive();
        if (runId !== runIdRef.current) {
          return;
        }
      }

      // Give the speaker path 150ms to go quiet so a repeat-after take never
      // catches the tail of the original.
      await sleep(PAUSE_SETTLE_MS);
      if (runId !== runIdRef.current) {
        return;
      }

      const mime = pickRecorderMime((candidate) =>
        typeof MediaRecorder.isTypeSupported === 'function'
          ? MediaRecorder.isTypeSupported(candidate)
          : false,
      );
      const recorderOptions: MediaRecorderOptions = {
        audioBitsPerSecond: RECORDER_AUDIO_BITS_PER_SECOND,
      };
      if (mime) {
        recorderOptions.mimeType = mime;
      }

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, recorderOptions);
      } catch {
        dispatch({ type: 'FAILED', error: 'start-failed' });
        toast.error(recorderErrorMessage('start-failed'));
        return;
      }

      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;
      recordingStartedAtRef.current = null;

      const started = new Promise<boolean>((resolve) => {
        let settled = false;
        const timeout = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        }, RECORDER_START_TIMEOUT_MS);
        recorder.addEventListener('start', () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            resolve(true);
          }
        });
      });

      recorder.addEventListener('dataavailable', (event) => {
        // A discarded run keeps its listener until GC; the identity check
        // makes sure its late chunks never land in the next take.
        collectRecorderChunk(
          recorderRef.current,
          recorder,
          chunksRef.current,
          event.data,
        );
      });
      recorder.addEventListener('error', () => {
        discardRef.current = true;
        chunksRef.current = [];
        if (recorderRef.current === recorder) {
          recorderRef.current = null;
        }
        stopRecorder(recorder);
        dispatch({ type: 'FAILED', error: 'start-failed' });
        optionsRef.current.onRecordingAborted();
        toast.error(recorderErrorMessage('start-failed'));
      });
      recorder.addEventListener('stop', () => {
        saveTake(runId);
      });

      dispatch({ type: 'PAUSE_CONFIRMED' });
      try {
        recorder.start(RECORDER_CHUNK_MS);
      } catch {
        dispatch({ type: 'FAILED', error: 'start-failed' });
        toast.error(recorderErrorMessage('start-failed'));
        return;
      }

      const didStart = await started;
      if (runId !== runIdRef.current) {
        // The learner cancelled/changed riff while `start()` was arming. The
        // recorder may still be live even though we are abandoning the run.
        discardRef.current = true;
        chunksRef.current = [];
        if (recorderRef.current === recorder) {
          recorderRef.current = null;
        }
        stopRecorder(recorder);
        return;
      }
      if (!didStart) {
        discardRef.current = true;
        chunksRef.current = [];
        if (recorderRef.current === recorder) {
          recorderRef.current = null;
        }
        // `start` may still fire after the timeout; stop it then.
        stopRecorder(recorder);
        dispatch({ type: 'FAILED', error: 'start-failed' });
        toast.error(recorderErrorMessage('start-failed'));
        return;
      }

      dispatch({ type: 'RECORDER_STARTED' });
      setAutoStop(autoStopMs(optionsRef.current.riffDurationMs));

      const beginRecording = () => {
        if (runId !== runIdRef.current) {
          return;
        }
        recordingStartedAtRef.current = Date.now();
        // The drill marks recording as soon as the recorder is live; there is
        // no countdown to cancel, so the take starts at the learner's voice.
        optionsRef.current.onDrillEvent({ type: 'RECORD_START' });
        setElapsedMs(0);
        const interval = window.setInterval(() => {
          if (recordingStartedAtRef.current !== null) {
            setElapsedMs(Date.now() - recordingStartedAtRef.current);
          }
        }, 200);
        timersRef.current.push(interval);
        const limit = autoStopMs(optionsRef.current.riffDurationMs);
        const timeout = window.setTimeout(() => {
          stop();
        }, limit);
        timersRef.current.push(timeout);
      };

      beginRecording();
    } finally {
      busyRef.current = false;
    }
  }, [
    clearTimers,
    ensureStream,
    requestPermission,
    saveTake,
    setPermission,
    stop,
  ]);

  const hasUnsavedWork =
    takes.length > 0 || isRecorderCapturing(state.stage) || state.stage === 'saving';

  useEffect(() => {
    if (!hasUnsavedWork) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => {
      // Chrome may ignore this for side panels; the take is still in-memory
      // only, which is why the card also says so before the learner starts.
      event.preventDefault();
      event.returnValue = 'Bản ghi chỉ nằm trong phiên này.';
      return event.returnValue;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedWork]);

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      clearTimers();
      cancelPermissionWait();
      const recorder = recorderRef.current;
      recorderRef.current = null;
      discardRef.current = true;
      chunksRef.current = [];
      stopRecorder(recorder);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      for (const take of takesRef.current) {
        URL.revokeObjectURL(take.url);
      }
      takesRef.current = [];
    };
  }, [cancelPermissionWait, clearTimers]);

  const activeTake = takes.at(-1) ?? null;

  return useMemo(
    () => ({
      stage: state.stage,
      elapsedMs,
      autoStopMs: autoStop,
      error: state.error,
      takes,
      activeTake,
      micPermission,
      micBlocked: micPermission === 'denied' || state.error === 'mic-denied',
      audioWarning,
      active: isRecorderActive(state.stage),
      capturing: isRecorderCapturing(state.stage),
      canStop:
        state.stage === 'recording' ||
        state.stage === 'permission' ||
        state.stage === 'waiting-pause' ||
        state.stage === 'arming',
      start,
      stop,
      reset,
      clearTakes,
      openSettings,
    }),
    [
      state.stage,
      state.error,
      elapsedMs,
      autoStop,
      takes,
      activeTake,
      micPermission,
      openSettings,
      audioWarning,
      start,
      stop,
      reset,
      clearTakes,
    ],
  );
}
