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

import type { DrillEvent } from '@/lib/drill';
import { isRouteError, isVideoState } from '@/app/sidepanel/guards';
import {
  AUTO_STOP_MIN_MS,
  MAX_TAKES,
  MIC_CONSTRAINTS,
  MIC_PROMPT_TIMEOUT_MS,
  PAUSE_POLL_MS,
  PAUSE_SETTLE_MS,
  PAUSE_WAIT_TIMEOUT_MS,
  RECORDER_AUDIO_BITS_PER_SECOND,
  RECORDER_CHUNK_MS,
  RECORDER_START_TIMEOUT_MS,
  audioSettingsWarning,
  autoStopMs,
  classifyMicError,
  collectRecorderChunk,
  createRecorderState,
  isRecorderActive,
  isRecorderCapturing,
  micPermissionFromState,
  pickRecorderMime,
  readMicPermissionMessage,
  recordedDurationMs,
  recorderErrorMessage,
  recorderReduce,
  siteSettingsUrl,
  stopRecorder,
  type MicErrorKind,
  type MicPermissionState,
  type RecorderError,
  type RecorderStage,
  type Take,
} from '@/lib/recorder';
import type { VideoState } from '@/lib/messages';
import { sendRouteMessage } from '@/app/sidepanel/messaging';
import { useRiffStore } from '@/app/sidepanel/store';

type UseRecorderOptions = {
  /** Riff length in media milliseconds; drives the auto-stop cap. */
  riffDurationMs: number;
  disabled: boolean;
  onDrillEvent: (event: DrillEvent) => void;
  onRecordingAborted: () => void;
  stopVideo: () => Promise<void>;
};

export type RecorderController = {
  stage: RecorderStage;
  elapsedMs: number;
  autoStopMs: number;
  error: RecorderError | null;
  takes: Take[];
  activeTake: Take | null;
  micPermission: MicPermissionState;
  micBlocked: boolean;
  /** Warning naming the actual take-stream settings; null when they matched. */
  audioWarning: string | null;
  active: boolean;
  capturing: boolean;
  canStop: boolean;
  start: () => Promise<void>;
  stop: () => void;
  reset: () => void;
  clearTakes: () => void;
  openSettings: () => void;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function queryMicPermission(): Promise<MicPermissionState> {
  if (!navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    });
    return micPermissionFromState(status.state);
  } catch {
    return 'unknown';
  }
}

function chromeApi(): typeof chrome | null {
  return typeof chrome === 'undefined' ? null : chrome;
}

function closeMicPage(tabIdRef: { current: number | null }): void {
  const id = tabIdRef.current;
  tabIdRef.current = null;
  if (id === null) {
    return;
  }
  try {
    void chromeApi()?.tabs?.remove(id).catch(() => undefined);
  } catch {
    // The learner may have closed the tab already.
  }
}

export function useRecorder(options: UseRecorderOptions): RecorderController {
  const [state, dispatch] = useReducer(recorderReduce, undefined, createRecorderState);
  const [takes, setTakes] = useState<Take[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [autoStop, setAutoStop] = useState(AUTO_STOP_MIN_MS);
  const [micPermission, setMicPermission] =
    useState<MicPermissionState>('unknown');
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
  const grantWaiterRef = useRef<((granted: boolean) => void) | null>(null);
  const pageDenialRef = useRef<MicErrorKind | null>(null);
  const micTabIdRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const runIdRef = useRef(0);
  const takeSeqRef = useRef(0);

  // A permission tab can outlive the grant waiter: on timeout/denial the tab
  // is intentionally left open so the learner can still grant and retry.
  // Keep one listener for the hook's lifetime, otherwise closing that tab
  // leaves the poll pinned to the old YouTube tab forever.
  useEffect(() => {
    const tabs = chromeApi()?.tabs;
    if (!tabs?.onRemoved?.addListener) {
      return;
    }

    const onTabRemoved = (removedId: number) => {
      if (removedId !== micTabIdRef.current) {
        return;
      }
      micTabIdRef.current = null;
      useRiffStore.getState().setPermissionPageOpen(false);

      const waiter = grantWaiterRef.current;
      if (!waiter) {
        return;
      }
      // The learner may close the tab right after granting; re-query once.
      window.setTimeout(() => {
        void queryMicPermission().then((permission) => {
          if (grantWaiterRef.current === waiter) {
            waiter(permission === 'granted');
          }
        });
      }, 300);
    };

    tabs.onRemoved.addListener(onTabRemoved);
    return () => {
      try {
        tabs.onRemoved.removeListener(onTabRemoved);
      } catch {
        // No tabs API in this context.
      }
    };
  }, []);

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

  const closePage = useCallback(() => {
    closeMicPage(micTabIdRef);
    useRiffStore.getState().setPermissionPageOpen(false);
  }, []);

  const openMicPage = useCallback(async (): Promise<boolean> => {
    // A page left open by an earlier attempt can still report a denial after
    // this run installs its waiter; close it before opening a new one.
    closePage();
    const api = chromeApi();
    const url = api?.runtime?.getURL?.('mic-permission.html');
    if (!api || !url || !api.tabs?.create) {
      return false;
    }

    // Pin the poll to this YouTube tab *before* the permission tab becomes
    // active: a 1s poll can fire while tabs.create is still resolving, and
    // the active-tab fallback would reset the drill and close this page.
    useRiffStore.getState().setPermissionPageOpen(true);
    try {
      const created = await api.tabs.create({ url, active: true });
      if (typeof created?.id === 'number') {
        micTabIdRef.current = created.id;
        return true;
      }
    } catch {
      // A restricted profile/window can refuse the tab.
    }
    useRiffStore.getState().setPermissionPageOpen(false);
    return false;
  }, [closePage]);

  const waitForGrant = useCallback(async (): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const startedAt = Date.now();
      let poll = 0;
      let timeout = 0;

      const cleanup = () => {
        window.clearInterval(poll);
        window.clearTimeout(timeout);
        if (grantWaiterRef.current === finish) {
          grantWaiterRef.current = null;
        }
      };

      const finish = (granted: boolean) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve(granted);
      };

      grantWaiterRef.current = finish;
      poll = window.setInterval(() => {
        void queryMicPermission().then((permission) => {
          if (permission === 'granted') {
            finish(true);
          } else if (permission === 'denied') {
            finish(false);
          } else if (Date.now() - startedAt >= MIC_PROMPT_TIMEOUT_MS) {
            finish(false);
          }
        });
      }, 1000);
      timeout = window.setTimeout(
        () => finish(false),
        MIC_PROMPT_TIMEOUT_MS + 1000,
      );
    });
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
      grantWaiterRef.current?.(false);
      discardRun();
      dispatch({ type: 'CANCEL' });
      clearTimers();
      closePage();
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
  }, [clearTimers, closePage]);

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
    pageDenialRef.current = null;
    clearTimers();
    grantWaiterRef.current?.(false);
    grantWaiterRef.current = null;
    closePage();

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
  }, [clearTakes, clearTimers, closePage]);

  const waitForVideoPaused = useCallback(async (): Promise<boolean> => {
    const deadline = Date.now() + PAUSE_WAIT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const tabId = useRiffStore.getState().tabId;
      const response = await sendRouteMessage({
        type: 'GET_VIDEO_STATE',
        tabId: tabId ?? undefined,
      });
      if (isRouteError(response)) {
        return false;
      }
      if (isVideoState(response)) {
        const video: VideoState = response;
        if (!video.hasVideo) {
          return false;
        }
        if (video.isAd || video.isLive) {
          return false;
        }
        if (video.paused) {
          return true;
        }
      }
      await sleep(PAUSE_POLL_MS);
    }
    return false;
  }, []);

  /**
   * Wait until the YouTube tab owns the window again after the permission tab
   * closes. First grants used to record while the permission page was still in
   * front, so the learner missed the start of the take. The wait is short and
   * best-effort; recording proceeds even if the tab never becomes active.
   */
  const waitForYouTubeTabActive = useCallback(async (): Promise<void> => {
    const api = chromeApi();
    const target = useRiffStore.getState().tabId;
    if (!api?.tabs?.query || target === null) {
      return;
    }
    const deadline = Date.now() + 800;
    while (Date.now() < deadline) {
      try {
        const tabs = await api.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (tabs.some((tab) => tab.id === target)) {
          return;
        }
      } catch {
        return;
      }
      await sleep(80);
    }
  }, []);

  const start = useCallback(async () => {
    if (busyRef.current || isRecorderActive(stateRef.current.stage)) {
      return;
    }
    if (optionsRef.current.disabled) {
      return;
    }
    busyRef.current = true;
    const runId = (runIdRef.current += 1);
    pageDenialRef.current = null;
    clearTimers();
    setElapsedMs(0);
    /** Only a run that opened the permission tab needs the tab-active wait. */
    let permissionPageOpened = false;

    try {
      let permission = await queryMicPermission();
      if (runId !== runIdRef.current) {
        return;
      }
      if (permission === 'denied') {
        setMicPermission('denied');
        dispatch({ type: 'MIC_DENIED', error: 'denied' });
        optionsRef.current.onDrillEvent({ type: 'MIC_DENIED' });
        return;
      }

      if (permission !== 'granted') {
        setMicPermission(permission);
        dispatch({ type: 'REQUEST_PERMISSION' });
        const pageOpened = await openMicPage();
        if (runId !== runIdRef.current) {
          return;
        }
        if (!pageOpened) {
          dispatch({ type: 'FAILED', error: 'mic-failed' });
          toast.error('Không mở được trang cấp quyền micro.');
          return;
        }
        permissionPageOpened = true;
        const granted = await waitForGrant();
        if (runId !== runIdRef.current) {
          return;
        }
        if (!granted) {
          const pageDenial = pageDenialRef.current;
          pageDenialRef.current = null;
          if (pageDenial) {
            // The mic page already reported the reason and the panel rendered
            // it; leave the page open for its settings deep link.
            return;
          }
          // A timeout is not a denial: keep the tab open so the learner can
          // still press Allow after reading, then retry from the panel.
          const finalPermission = await queryMicPermission();
          if (runId !== runIdRef.current) {
            return;
          }
          if (finalPermission === 'denied') {
            setMicPermission('denied');
            dispatch({ type: 'MIC_DENIED', error: 'denied' });
            optionsRef.current.onDrillEvent({ type: 'MIC_DENIED' });
          } else {
            dispatch({ type: 'CANCEL' });
            toast.info('Chưa có quyền micro — bấm Ghi âm để thử lại.');
          }
          return;
        }
        permission = 'granted';
        setMicPermission('granted');
        closePage();
        optionsRef.current.onDrillEvent({ type: 'MIC_GRANTED' });
      }

      dispatch({ type: 'REQUEST_PERMISSION' });
      dispatch({ type: 'PERMISSION_GRANTED' });

      let stream: MediaStream;
      try {
        stream = await ensureStream();
      } catch (error) {
        const kind = classifyMicError(
          error instanceof Error ? error : { name: undefined },
        );
        setMicPermission(kind === 'denied' ? 'denied' : 'unknown');
        dispatch({ type: 'MIC_DENIED', error: kind });
        optionsRef.current.onDrillEvent({ type: 'MIC_DENIED' });
        toast.error(recorderErrorMessage(kind === 'denied' ? 'mic-denied' : kind === 'not-found' ? 'mic-not-found' : 'mic-failed'));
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
    closePage,
    ensureStream,
    openMicPage,
    saveTake,
    stop,
    waitForGrant,
    waitForVideoPaused,
    waitForYouTubeTabActive,
  ]);

  const openSettings = useCallback(() => {
    const api = chromeApi();
    const id = api?.runtime?.id;
    if (!api || !id) {
      toast.error(
        'Không mở được cài đặt micro — mở chrome://settings/content/siteDetails thủ công.',
      );
      return;
    }
    const failed = () => {
      toast.error(
        'Không mở được cài đặt micro — mở chrome://settings/content/siteDetails và chọn Cho phép cho Riff.',
      );
    };
    try {
      api.tabs.create({ url: siteSettingsUrl(id) }).catch(failed);
    } catch {
      // chrome.tabs.create can be unavailable in tests or restricted builds.
      failed();
    }
  }, []);

  const handleGranted = useCallback(() => {
    setMicPermission('granted');
    if (stateRef.current.error === 'mic-denied') {
      dispatch({ type: 'CANCEL' });
      optionsRef.current.onDrillEvent({ type: 'MIC_GRANTED' });
    }
    grantWaiterRef.current?.(true);
    // Close the permission tab now instead of leaving it up for a success
    // animation: `start()` waits for the YouTube tab, then records at once.
    if (micTabIdRef.current !== null) {
      closePage();
    }
  }, [closePage]);

  useEffect(() => {
    const handleMessage = (message: unknown) => {
      const parsed = readMicPermissionMessage(message);
      if (!parsed) {
        return;
      }
      if (parsed.type === 'MIC_PERMISSION_GRANTED') {
        handleGranted();
        return;
      }

      // Only a run that is currently waiting for an answer may turn this into
      // a denial. `openMicPage` closes any page left over from an earlier
      // attempt before a new waiter exists, so a message seen while waiting
      // belongs to the current run; a late one after it settles is ignored.
      if (grantWaiterRef.current === null) {
        return;
      }
      pageDenialRef.current = parsed.reason;
      setMicPermission(parsed.reason === 'denied' ? 'denied' : 'unknown');
      dispatch({ type: 'MIC_DENIED', error: parsed.reason });
      optionsRef.current.onDrillEvent({ type: 'MIC_DENIED' });
      grantWaiterRef.current?.(false);
      // Keep the page open: it shows the denial instructions and the settings
      // deep link. The panel closes it once permission is actually granted.
    };

    chromeApi()?.runtime?.onMessage.addListener(handleMessage);
    return () => {
      chromeApi()?.runtime?.onMessage.removeListener(handleMessage);
    };
  }, [handleGranted]);

  useEffect(() => {
    let disposed = false;
    const check = () => {
      void queryMicPermission().then((permission) => {
        if (disposed || permission === 'unknown') {
          return;
        }
        setMicPermission(permission);
        if (permission === 'granted') {
          handleGranted();
        }
      });
    };

    check();
    const onFocus = () => check();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        check();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [handleGranted]);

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
      grantWaiterRef.current?.(false);
      grantWaiterRef.current = null;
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
  }, [clearTimers]);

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
      micBlocked:
        micPermission === 'denied' || state.error === 'mic-denied',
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
      audioWarning,
      start,
      stop,
      reset,
      clearTakes,
      openSettings,
    ],
  );
}
