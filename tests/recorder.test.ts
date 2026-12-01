import { describe, expect, it } from 'vitest';

import {
  ABA_GAP_MS,
  AUTO_STOP_MAX_MS,
  AUTO_STOP_MIN_MS,
  MAX_TAKES,
  MIC_CONSTRAINTS,
  RECORDER_AUDIO_BITS_PER_SECOND,
  autoStopMs,
  classifyMicError,
  compareTakeDuration,
  createRecorderState,
  micPermissionFromState,
  pickRecorderMime,
  readMicPermissionMessage,
  recorderErrorMessage,
  recorderReduce,
  recordedDurationMs,
  siteSettingsUrl,
  type RecorderEvent,
  type RecorderState,
} from '../lib/recorder';

function apply(state: RecorderState, ...events: RecorderEvent[]): RecorderState {
  return events.reduce(recorderReduce, state);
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

describe('recorderReduce', () => {
  it('runs permission -> pause -> arming -> countdown -> recording -> saving', () => {
    let state = createRecorderState();
    expect(state).toEqual({ stage: 'idle', countdown: 0, error: null });

    state = apply(state, { type: 'REQUEST_PERMISSION' });
    expect(state.stage).toBe('permission');

    state = apply(state, { type: 'PERMISSION_GRANTED' });
    expect(state.stage).toBe('waiting-pause');

    state = apply(state, { type: 'PAUSE_CONFIRMED' });
    expect(state.stage).toBe('arming');

    state = apply(state, { type: 'RECORDER_STARTED' });
    expect(state.stage).toBe('countdown');
    expect(state.countdown).toBe(3);

    state = apply(state, { type: 'COUNTDOWN_TICK' });
    state = apply(state, { type: 'COUNTDOWN_TICK' });
    expect(state.stage).toBe('countdown');
    expect(state.countdown).toBe(1);

    state = apply(state, { type: 'COUNTDOWN_TICK' });
    expect(state.stage).toBe('recording');
    expect(state.countdown).toBe(0);

    state = apply(state, { type: 'STOP_REQUESTED' });
    expect(state.stage).toBe('saving');

    state = apply(state, { type: 'TAKE_SAVED' });
    expect(state).toEqual({ stage: 'idle', countdown: 0, error: null });
  });

  it('records a denied mic as an error and resets on cancel', () => {
    let state = apply(createRecorderState(), { type: 'REQUEST_PERMISSION' });
    state = apply(state, { type: 'MIC_DENIED', error: 'denied' });

    expect(state.stage).toBe('idle');
    expect(state.error).toBe('mic-denied');

    state = apply(state, { type: 'CANCEL' });
    expect(state).toEqual(createRecorderState());
  });

  it('ignores out-of-order events without changing state', () => {
    const idle = createRecorderState();
    expect(apply(idle, { type: 'PERMISSION_GRANTED' })).toBe(idle);
    expect(apply(idle, { type: 'COUNTDOWN_TICK' })).toBe(idle);
    expect(apply(idle, { type: 'STOP_REQUESTED' })).toBe(idle);
    expect(apply(idle, { type: 'TAKE_SAVED' })).toBe(idle);

    const recording = apply(
      idle,
      { type: 'REQUEST_PERMISSION' },
      { type: 'PERMISSION_GRANTED' },
      { type: 'PAUSE_CONFIRMED' },
      { type: 'RECORDER_STARTED' },
      { type: 'COUNTDOWN_TICK' },
      { type: 'COUNTDOWN_TICK' },
      { type: 'COUNTDOWN_TICK' },
    );
    expect(apply(recording, { type: 'PERMISSION_GRANTED' })).toBe(recording);
    expect(apply(recording, { type: 'PAUSE_CONFIRMED' })).toBe(recording);
  });

  it('cancels a countdown without entering the saving state', () => {
    const counting = apply(
      createRecorderState(),
      { type: 'REQUEST_PERMISSION' },
      { type: 'PERMISSION_GRANTED' },
      { type: 'PAUSE_CONFIRMED' },
      { type: 'RECORDER_STARTED' },
    );

    expect(apply(counting, { type: 'STOP_REQUESTED' })).toBe(counting);
    expect(apply(counting, { type: 'CANCEL' })).toEqual(createRecorderState());
  });

  it('maps failures to user-facing copy', () => {
    expect(recorderErrorMessage('mic-denied')).toContain('chặn');
    expect(recorderErrorMessage('mic-not-found')).toContain('Không tìm thấy');
    expect(recorderErrorMessage('pause-timeout')).toContain('dừng');
    expect(recorderErrorMessage('start-failed')).toContain('khởi động');
  });
});
