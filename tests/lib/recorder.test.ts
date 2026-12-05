import { describe, expect, it } from 'vitest';

import {
  ABA_GAP_MS,
  AUTO_STOP_MAX_MS,
  AUTO_STOP_MIN_MS,
  MAX_TAKES,
  MIC_CONSTRAINTS,
  RECORDER_AUDIO_BITS_PER_SECOND,
  MIC_IMMEDIATE_REJECTION_MS,
  audioSettingsWarning,
  autoStopMs,
  classifyMicError,
  classifyMicFailure,
  collectRecorderChunk,
  compareTakeDuration,
  createRecorderState,
  micPermissionFromState,
  pickRecorderMime,
  readMicPermissionMessage,
  recorderErrorMessage,
  recorderReduce,
  recordedDurationMs,
  runAbaSequence,
  siteSettingsUrl,
  stopRecorder,
  type RecorderEvent,
  type RecorderHandle,
  type RecorderState,
} from '@/lib/recorder';

function apply(state: RecorderState, ...events: RecorderEvent[]): RecorderState {
  return events.reduce(recorderReduce, state);
}

/** Minimal MediaRecorder stand-in: `start` fires only when the test says so. */
class FakeRecorder implements RecorderHandle {
  state = 'inactive';
  stopCalls = 0;
  private listeners: Array<{ listener: () => void; once: boolean }> = [];

  stop = (): void => {
    this.stopCalls += 1;
    this.state = 'inactive';
  };

  addEventListener = (
    type: 'start',
    listener: () => void,
    options?: { once?: boolean },
  ): void => {
    if (type === 'start') {
      this.listeners.push({ listener, once: Boolean(options?.once) });
    }
  };

  start(): void {
    this.state = 'recording';
    const listeners = [...this.listeners];
    this.listeners = this.listeners.filter((entry) => !entry.once);
    for (const entry of listeners) {
      entry.listener();
    }
  }
}

describe('recorder constants', () => {
  it('matches design spec §8.2/§8.3', () => {
    expect(MIC_CONSTRAINTS).toMatchObject({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      sampleRate: 48_000,
    });
    expect(RECORDER_AUDIO_BITS_PER_SECOND).toBe(128_000);
    expect(AUTO_STOP_MIN_MS).toBe(6000);
    expect(AUTO_STOP_MAX_MS).toBe(15_000);
    expect(ABA_GAP_MS).toBe(400);
    expect(MAX_TAKES).toBe(2);
  });
});

describe('pickRecorderMime', () => {
  it('prefers Opus, then plain WebM, then the browser default', () => {
    const supported = new Set(['audio/webm;codecs=opus', 'audio/webm']);
    expect(pickRecorderMime((mime) => supported.has(mime))).toBe(
      'audio/webm;codecs=opus',
    );
    expect(pickRecorderMime((mime) => mime === 'audio/webm')).toBe('audio/webm');
    expect(pickRecorderMime(() => false)).toBe('');
  });
});

describe('autoStopMs', () => {
  it('uses segmentDuration + 2s inside the 6–15s cap', () => {
    expect(autoStopMs(4000)).toBe(6000);
    expect(autoStopMs(5000)).toBe(7000);
    expect(autoStopMs(2500)).toBe(6000);
    expect(autoStopMs(13_000)).toBe(15_000);
    expect(autoStopMs(20_000)).toBe(15_000);
  });

  it('falls back to the minimum for missing or broken durations', () => {
    expect(autoStopMs(0)).toBe(6000);
    expect(autoStopMs(-1000)).toBe(6000);
    expect(autoStopMs(Number.NaN)).toBe(6000);
    expect(autoStopMs(Number.POSITIVE_INFINITY)).toBe(6000);
  });
});

describe('recordedDurationMs', () => {
  it('measures wall-clock recording time and never goes negative', () => {
    expect(recordedDurationMs(1000, 2500)).toBe(1500);
    expect(recordedDurationMs(2000, 1000)).toBe(0);
    expect(recordedDurationMs(Number.NaN, 1000)).toBe(0);
  });
});

describe('compareTakeDuration', () => {
  it('reports longer, shorter and close takes with Vietnamese decimals', () => {
    expect(compareTakeDuration(6400, 5000)).toEqual({
      direction: 'longer',
      deltaMs: 1400,
      text: 'Bạn nói dài hơn 1,4 giây.',
    });
    expect(compareTakeDuration(4200, 5000)).toEqual({
      direction: 'shorter',
      deltaMs: 800,
      text: 'Bạn nói ngắn hơn 0,8 giây.',
    });
    expect(compareTakeDuration(5200, 5000).direction).toBe('close');
    expect(compareTakeDuration(5200, 5000).text).toContain('gần bằng');
    expect(compareTakeDuration(Number.NaN, 5000).direction).toBe('close');
  });
});

describe('classifyMicFailure (in-page Permissions-Policy fallback)', () => {
  it('flags the page policy even when the rejection took a while', () => {
    expect(
      classifyMicFailure({
        errorName: 'NotAllowedError',
        microphoneAllowed: false,
        permissionState: 'prompt',
        elapsedMs: 5000,
      }),
    ).toBe('policy-blocked');
  });

  it('flags an immediate NotAllowed without a possible prompt', () => {
    expect(
      classifyMicFailure({
        errorName: 'NotAllowedError',
        microphoneAllowed: null,
        permissionState: 'prompt',
        elapsedMs: MIC_IMMEDIATE_REJECTION_MS,
      }),
    ).toBe('policy-blocked');
    // A granted extension can reject at once only when something above the
    // extension (the page policy) blocks the iframe.
    expect(
      classifyMicFailure({
        errorName: 'NotAllowedError',
        microphoneAllowed: null,
        permissionState: 'granted',
        elapsedMs: 2,
      }),
    ).toBe('policy-blocked');
  });

  it('keeps a normal user denial a denial', () => {
    expect(
      classifyMicFailure({
        errorName: 'NotAllowedError',
        microphoneAllowed: true,
        permissionState: 'prompt',
        elapsedMs: MIC_IMMEDIATE_REJECTION_MS + 1,
      }),
    ).toBe('denied');
    // The prompt itself takes human time; a slow rejection is a choice.
    expect(
      classifyMicFailure({
        errorName: 'NotAllowedError',
        microphoneAllowed: null,
        permissionState: 'prompt',
        elapsedMs: 8000,
      }),
    ).toBe('denied');
    // A remembered block rejects immediately but is still the learner's denial.
    expect(
      classifyMicFailure({
        errorName: 'NotAllowedError',
        microphoneAllowed: null,
        permissionState: 'denied',
        elapsedMs: 2,
      }),
    ).toBe('denied');
    // When the policy API says the mic is allowed, an immediate rejection is
    // not the page policy; keep the existing denial recovery path.
    expect(
      classifyMicFailure({
        errorName: 'NotAllowedError',
        microphoneAllowed: true,
        permissionState: 'prompt',
        elapsedMs: 2,
      }),
    ).toBe('denied');
  });

  it('keeps hardware and unknown failures unchanged', () => {
    expect(
      classifyMicFailure({
        errorName: 'NotFoundError',
        microphoneAllowed: false,
      }),
    ).toBe('not-found');
    expect(
      classifyMicFailure({
        errorName: 'OverconstrainedError',
        microphoneAllowed: false,
      }),
    ).toBe('failed');
    expect(
      classifyMicFailure({ errorName: undefined, microphoneAllowed: null }),
    ).toBe('failed');
    expect(
      classifyMicFailure({
        errorName: 'NotAllowedError',
        microphoneAllowed: null,
        elapsedMs: null,
      }),
    ).toBe('denied');
  });
});

describe('microphone errors and permissions', () => {
  it('classifies NotAllowed and NotFound distinctly', () => {
    expect(classifyMicError({ name: 'NotAllowedError' })).toBe('denied');
    expect(classifyMicError({ name: 'SecurityError' })).toBe('denied');
    expect(classifyMicError({ name: 'NotFoundError' })).toBe('not-found');
    expect(classifyMicError({ name: 'DevicesNotFoundError' })).toBe('not-found');
    expect(classifyMicError({ name: 'OverconstrainedError' })).toBe('failed');
    expect(classifyMicError(null)).toBe('failed');
  });

  it('maps permission query states', () => {
    expect(micPermissionFromState('granted')).toBe('granted');
    expect(micPermissionFromState('denied')).toBe('denied');
    expect(micPermissionFromState('prompt')).toBe('prompt');
    expect(micPermissionFromState('weird')).toBe('unknown');
  });

  it('builds the Chrome site-settings deep link', () => {
    expect(siteSettingsUrl('abcdef')).toBe(
      'chrome://settings/content/siteDetails?site=chrome-extension%3A%2F%2Fabcdef%2F',
    );
  });

  it('reads the mic-page messages and keeps denial reasons distinct', () => {
    expect(readMicPermissionMessage({ type: 'MIC_PERMISSION_GRANTED' })).toEqual({
      type: 'MIC_PERMISSION_GRANTED',
    });
    expect(
      readMicPermissionMessage({
        type: 'MIC_PERMISSION_DENIED',
        reason: 'not-found',
      }),
    ).toEqual({ type: 'MIC_PERMISSION_DENIED', reason: 'not-found' });
    expect(
      readMicPermissionMessage({ type: 'MIC_PERMISSION_DENIED', reason: 'x' }),
    ).toEqual({ type: 'MIC_PERMISSION_DENIED', reason: 'failed' });
    expect(readMicPermissionMessage({ type: 'OTHER' })).toBeNull();
    expect(readMicPermissionMessage(null)).toBeNull();
  });
});

describe('recorder lifecycle', () => {
  it('stops a recorder that starts after the run was discarded', () => {
    const recorder = new FakeRecorder();
    const chunks: Blob[] = [];

    // The run was cancelled while `start()` was still arming: state is
    // `inactive`, so stop now is a no-op and the late start must be caught.
    stopRecorder(recorder);
    expect(recorder.stopCalls).toBe(0);

    recorder.start();
    expect(recorder.stopCalls).toBe(1);

    // Chunks from the discarded recorder must never reach the shared buffer.
    expect(
      collectRecorderChunk(null, recorder, chunks, new Blob(['late'])),
    ).toBe(false);
    expect(chunks).toHaveLength(0);

    expect(
      collectRecorderChunk(recorder, recorder, chunks, new Blob(['live'])),
    ).toBe(true);
    expect(chunks).toHaveLength(1);
  });

  it('stops an active recorder immediately', () => {
    const recorder = new FakeRecorder();
    recorder.start();

    stopRecorder(recorder);

    expect(recorder.stopCalls).toBe(1);
  });
});

describe('audioSettingsWarning', () => {
  it('warns only when the device ignored mono/48 kHz', () => {
    expect(audioSettingsWarning({ sampleRate: 48_000, channelCount: 1 })).toBeNull();
    expect(audioSettingsWarning(null)).toBeNull();
    expect(audioSettingsWarning({})).toBeNull();
    expect(audioSettingsWarning({ sampleRate: 44_100, channelCount: 1 })).toContain(
      '44100 Hz',
    );
    expect(audioSettingsWarning({ sampleRate: 48_000, channelCount: 2 })).toContain(
      '2 kênh',
    );
  });
});

describe('runAbaSequence', () => {
  it('plays original -> take -> original with gaps', async () => {
    const events: string[] = [];
    const result = await runAbaSequence({
      playOriginal: async (pass) => {
        events.push(`original-${pass}`);
        return true;
      },
      playTake: async () => {
        events.push('take');
        return true;
      },
      wait: async (ms) => {
        events.push(`wait-${ms}`);
      },
      onStage: (stage) => events.push(`stage-${stage}`),
      onError: (message) => events.push(`error-${message}`),
      cancelled: () => false,
    });

    expect(result).toBe(true);
    expect(events).toEqual([
      'stage-original',
      'original-1',
      `wait-${ABA_GAP_MS}`,
      'stage-take',
      'take',
      `wait-${ABA_GAP_MS}`,
      'stage-original',
      'original-2',
    ]);
  });

  it('stops after a failed original and reports one error', async () => {
    const errors: string[] = [];
    const result = await runAbaSequence({
      playOriginal: async () => false,
      playTake: async () => {
        throw new Error('a failed original must not reach the take');
      },
      wait: async () => {},
      onStage: () => {},
      onError: (message) => errors.push(message),
      cancelled: () => false,
    });

    expect(result).toBe(false);
    expect(errors).toEqual(['Bản gốc chưa phát xong — thử lại.']);
  });

  it('reports a failed take with the guided card labels', async () => {
    const errors: string[] = [];
    const result = await runAbaSequence({
      playOriginal: async () => true,
      playTake: async () => false,
      wait: async () => {},
      onStage: () => {},
      onError: (message) => errors.push(message),
      cancelled: () => false,
    });

    expect(result).toBe(false);
    expect(errors).toEqual([
      'Không phát được bản của bạn — bấm Nghe lần lượt để thử lại.',
    ]);
  });

  it('does not play a take when the pair was cancelled during the gap', async () => {
    let cancelled = false;
    const events: string[] = [];
    const result = await runAbaSequence({
      playOriginal: async () => true,
      playTake: async () => {
        events.push('take');
        return true;
      },
      wait: async () => {
        cancelled = true;
      },
      onStage: (stage) => events.push(stage),
      onError: () => events.push('error'),
      cancelled: () => cancelled,
    });

    expect(result).toBe(false);
    expect(events).not.toContain('take');
    expect(events).not.toContain('error');
  });
});

describe('recorderReduce', () => {
  it('runs permission -> pause -> arming -> recording -> saving', () => {
    let state = createRecorderState();
    expect(state).toEqual({ stage: 'idle', error: null });

    state = apply(state, { type: 'REQUEST_PERMISSION' });
    expect(state.stage).toBe('permission');

    state = apply(state, { type: 'PERMISSION_GRANTED' });
    expect(state.stage).toBe('waiting-pause');

    state = apply(state, { type: 'PAUSE_CONFIRMED' });
    expect(state.stage).toBe('arming');

    state = apply(state, { type: 'RECORDER_STARTED' });
    expect(state.stage).toBe('recording');

    state = apply(state, { type: 'STOP_REQUESTED' });
    expect(state.stage).toBe('saving');

    state = apply(state, { type: 'TAKE_SAVED' });
    expect(state).toEqual({ stage: 'idle', error: null });
  });

  it('records a denied mic as an error and resets on cancel', () => {
    let state = apply(createRecorderState(), { type: 'REQUEST_PERMISSION' });
    state = apply(state, { type: 'MIC_DENIED', error: 'denied' });

    expect(state.stage).toBe('idle');
    expect(state.error).toBe('mic-denied');

    state = apply(state, { type: 'CANCEL' });
    expect(state).toEqual(createRecorderState());
  });

  it('records a policy-blocked mic as its own error, not a denial', () => {
    const state = apply(createRecorderState(), { type: 'MIC_POLICY_BLOCKED' });

    expect(state).toEqual({ stage: 'idle', error: 'mic-policy-blocked' });
    expect(recorderErrorMessage('mic-policy-blocked')).toContain('side panel');
    expect(recorderErrorMessage('mic-policy-blocked')).not.toBe(
      recorderErrorMessage('mic-denied'),
    );
  });

  it('clears a stale error without touching the stage', () => {
    const failed = apply(createRecorderState(), {
      type: 'FAILED',
      error: 'pause-timeout',
    });

    expect(apply(failed, { type: 'CLEAR_ERROR' })).toEqual(createRecorderState());
  });

  it('ignores out-of-order events without changing state', () => {
    const idle = createRecorderState();
    expect(apply(idle, { type: 'PERMISSION_GRANTED' })).toBe(idle);
    expect(apply(idle, { type: 'STOP_REQUESTED' })).toBe(idle);
    expect(apply(idle, { type: 'TAKE_SAVED' })).toBe(idle);

    const recording = apply(
      idle,
      { type: 'REQUEST_PERMISSION' },
      { type: 'PERMISSION_GRANTED' },
      { type: 'PAUSE_CONFIRMED' },
      { type: 'RECORDER_STARTED' },
    );
    expect(apply(recording, { type: 'PERMISSION_GRANTED' })).toBe(recording);
    expect(apply(recording, { type: 'PAUSE_CONFIRMED' })).toBe(recording);
    expect(apply(recording, { type: 'RECORDER_STARTED' })).toBe(recording);
  });

  it('cancels while arming without entering the saving state', () => {
    const arming = apply(
      createRecorderState(),
      { type: 'REQUEST_PERMISSION' },
      { type: 'PERMISSION_GRANTED' },
      { type: 'PAUSE_CONFIRMED' },
    );

    expect(apply(arming, { type: 'STOP_REQUESTED' })).toBe(arming);
    expect(apply(arming, { type: 'CANCEL' })).toEqual(createRecorderState());
  });

  it('maps failures to user-facing copy', () => {
    expect(recorderErrorMessage('mic-denied')).toContain('chặn');
    expect(recorderErrorMessage('mic-not-found')).toContain('Không tìm thấy');
    expect(recorderErrorMessage('pause-timeout')).toContain('dừng');
    expect(recorderErrorMessage('start-failed')).toContain('khởi động');
  });

  it('uses the guided card labels instead of the removed drill controls', () => {
    const copy = (
      [
        'mic-denied',
        'mic-not-found',
        'mic-failed',
        'pause-timeout',
        'start-failed',
        'no-video',
      ] as const
    )
      .map(recorderErrorMessage)
      .join(' ');

    expect(copy).not.toMatch(/Ghi âm|Phát riff|Nghe cặp/);
    expect(copy).toContain('Nói lại');
    expect(copy).toContain('Nghe mẫu');
  });
});
