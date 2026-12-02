import { describe, expect, it } from 'vitest';

import { CUE_TAG_LABELS, cueHint } from '../lib/cues';
import type {
  Segment,
  TranscriptResult,
  VideoState,
} from '../lib/messages';
import type { Progress, VideoRecord } from '../lib/storage';
import {
  GAP_MIN_MS,
  canStartRecording,
  canStartTake2,
  clampRate,
  clampRepeats,
  commandErrorMessage,
  countPracticed,
  createDefaultProgress,
  createRiffStore,
  freshPointMs,
  gapMsForRange,
  isManualRangeValid,
  loopStoppedMessage,
  nextRiffState,
  nextSegmentId,
  normalizeLoopRange,
  planTranscriptLoad,
  pollTabId,
  retryFocusHint,
  selectLoopRange,
  setDraftPoint,
  shouldLoadAfterAd,
  shouldLoadVideoNow,
  transcriptFailureCopy,
} from '../entrypoints/sidepanel/store';

const VIDEO_ID = 'dQw4w9WgXcQ';
const NEXT_VIDEO_ID = 'bbbbbbbbbbb';

const SEGMENTS: Segment[] = [
  { id: 'seg_1000', startMs: 1000, endMs: 5000, text: 'the first riff' },
  { id: 'seg_6000', startMs: 6000, endMs: 10000, text: 'the second riff' },
];

function videoState(overrides: Partial<VideoState> = {}): VideoState {
  return {
    tabId: 7,
    videoId: VIDEO_ID,
    currentTime: 12,
    duration: 120,
    paused: true,
    hasVideo: true,
    isLive: false,
    isAd: false,
    ...overrides,
  };
}

function transcript(
  overrides: Partial<Extract<TranscriptResult, { ok: true }>> = {},
): Extract<TranscriptResult, { ok: true }> {
  return {
    ok: true,
    videoId: VIDEO_ID,
    title: 'A talk',
    channel: 'A channel',
    durationMs: 120_000,
    thumbnailUrl: 'https://i.ytimg.com/vi/x/mqdefault.jpg',
    track: 'manual',
    lang: 'en',
    format: 'srv3',
    segments: SEGMENTS,
    parserVersion: 2,
    ...overrides,
  };
}

function readyStore() {
  const store = createRiffStore();
  store.getState().applyVideoState(videoState());
  store.getState().setProgress(createDefaultProgress());
  store.getState().applyTranscript(transcript());
  return store;
}

function progressWith(overrides: Partial<Progress> = {}): Progress {
  return { ...createDefaultProgress(0), ...overrides };
}

const CACHED_RECORD: VideoRecord = {
  videoId: VIDEO_ID,
  title: 'A talk',
  channel: 'A channel',
  durationMs: 120_000,
  thumbnailUrl: 'https://i.ytimg.com/vi/x/mqdefault.jpg',
  transcript: {
    segments: SEGMENTS,
    track: 'manual',
    format: 'srv3',
    lang: 'en',
    fetchedAt: 1,
    parserVersion: 2,
  },
};

describe('side-panel store defaults', () => {
  it('starts from the design-spec loop defaults', () => {
    const state = createRiffStore().getState();

    expect(state.status).toBe('loading');
    expect(state.repeats).toBe(3);
    expect(state.rate).toBe(1);
    expect(state.gapMode).toBe('normal');
    expect(state.loopPhase).toBe('idle');
    expect(state.progressReady).toBe(false);
  });
});

describe('gap and manual range rules', () => {
  it('computes the normal gap as 55% with a 1s floor', () => {
    expect(gapMsForRange(1000, 5000, 'normal')).toBe(2200);
    expect(gapMsForRange(1000, 2000, 'short')).toBe(GAP_MIN_MS);
    expect(gapMsForRange(0, 8000, 'long')).toBe(7200);
  });

  it('keeps B at least 500ms after A', () => {
    expect(normalizeLoopRange(1000, 1200, 10_000)).toEqual({
      startMs: 1000,
      endMs: 1500,
    });
  });

  it('clamps both points inside the video', () => {
    expect(normalizeLoopRange(9800, 12_000, 10_000)).toEqual({
      startMs: 9500,
      endMs: 10_000,
    });
  });

  it('rejects media shorter than the minimum riff', () => {
    expect(normalizeLoopRange(0, 5000, 400)).toBeNull();
  });

  it('pushes B when A is set past the old end', () => {
    expect(setDraftPoint({ aMs: 1000, bMs: 3000 }, 'a', 2800, 10_000)).toEqual({
      aMs: 2800,
      bMs: 3300,
    });
  });

  it('pushes B to A + 500ms when B is set too early', () => {
    expect(setDraftPoint({ aMs: 1000, bMs: 3000 }, 'b', 1200, 10_000)).toEqual({
      aMs: 1000,
      bMs: 1500,
    });
  });

  it('reports invalid manual drafts', () => {
    expect(isManualRangeValid({ aMs: null, bMs: 3000 })).toBe(false);
    expect(isManualRangeValid({ aMs: 1000, bMs: 1200 })).toBe(false);
    expect(isManualRangeValid({ aMs: 1000, bMs: 1500 })).toBe(true);
  });
});

describe('session transitions', () => {
  it('resets on the first video identity and reports the reset', () => {
    const store = createRiffStore();
    const result = store.getState().applyVideoState(videoState());

    expect(result).toEqual({ reset: true });
    expect(store.getState().status).toBe('loading');
    expect(store.getState().videoId).toBe(VIDEO_ID);
    expect(store.getState().transcriptLoading).toBe(true);
  });

  it('updates the clock without resetting for the same video', () => {
    const store = readyStore();
    const result = store.getState().applyVideoState(videoState({ currentTime: 20.5 }));

    expect(result).toEqual({ reset: false });
    expect(store.getState().currentTimeMs).toBe(20_500);
    expect(store.getState().segments).toHaveLength(2);
  });

  it('clears transcript and loop data when the video changes, keeping preferences', () => {
    const store = readyStore();
    store.getState().setRepeats(5);
    store.getState().setRate(1.25);
    store.getState().setGapMode('long');
    store.getState().addLoopMark({ id: 'mark_1000_5000', startMs: 1000, endMs: 5000 });

    const result = store
      .getState()
      .applyVideoState(videoState({ tabId: 9, videoId: NEXT_VIDEO_ID }));

    const state = store.getState();
    expect(result).toEqual({ reset: true });
    expect(state.status).toBe('loading');
    expect(state.tabId).toBe(9);
    expect(state.videoId).toBe(NEXT_VIDEO_ID);
    expect(state.segments).toBeNull();
    expect(state.progress.loopMarks).toHaveLength(0);
    expect(state.activeSegmentId).toBeNull();
    expect(state.progressReady).toBe(false);
    expect(state.repeats).toBe(5);
    expect(state.rate).toBe(1.25);
    expect(state.gapMode).toBe('long');
  });

  it('pins the polled tab only while the mic permission page is open', () => {
    expect(pollTabId({ permissionPageOpen: false, tabId: 7 })).toBeUndefined();
    expect(pollTabId({ permissionPageOpen: true, tabId: 7 })).toBe(7);
    expect(pollTabId({ permissionPageOpen: true, tabId: null })).toBeUndefined();
  });

  it('tracks whether the mic permission page is open', () => {
    const store = createRiffStore();
    expect(store.getState().permissionPageOpen).toBe(false);
    store.getState().setPermissionPageOpen(true);
    expect(store.getState().permissionPageOpen).toBe(true);
  });

  it('renders no-video when the tab has no player', () => {
    const store = readyStore();
    store.getState().applyVideoState(videoState({ hasVideo: false, videoId: null }));

    expect(store.getState().status).toBe('no-video');
    expect(store.getState().videoId).toBeNull();
    expect(store.getState().segments).toBeNull();
  });

  it('turns a live video into live-unsupported without loading captions', () => {
    const store = createRiffStore();
    const result = store
      .getState()
      .applyVideoState(videoState({ isLive: true, duration: Number.POSITIVE_INFINITY }));

    expect(result.reset).toBe(true);
    expect(store.getState().status).toBe('live-unsupported');
    expect(store.getState().transcriptLoading).toBe(false);
  });
});

describe('transcript application', () => {
  it('selects the persisted segment when it still exists, else the first', () => {
    const store = createRiffStore();
    store.getState().applyVideoState(videoState());
    store
      .getState()
      .setProgress(progressWith({ activeSegmentId: 'seg_6000' }));
    store.getState().applyTranscript(transcript());

    expect(store.getState().activeSegmentId).toBe('seg_6000');
    expect(store.getState().progress.activeSegmentId).toBe('seg_6000');
    expect(selectLoopRange(store.getState())).toMatchObject({
      id: 'seg_6000',
      startMs: 6000,
      endMs: 10_000,
      source: 'segment',
    });
  });

  it('falls back to the first segment when progress points at another video', () => {
    const store = createRiffStore();
    store.getState().applyVideoState(videoState());
    store
      .getState()
      .setProgress(progressWith({ activeSegmentId: 'seg_999999' }));
    store.getState().applyTranscript(transcript());

    expect(store.getState().activeSegmentId).toBe('seg_1000');
  });

  it('ignores a stale transcript for another video', () => {
    const store = readyStore();
    store.getState().applyTranscript(transcript({ videoId: NEXT_VIDEO_ID }));

    expect(store.getState().videoId).toBe(VIDEO_ID);
    expect(store.getState().segments).toHaveLength(2);
  });

  it('turns an empty track into manual mode', () => {
    const store = createRiffStore();
    store.getState().applyVideoState(videoState());
    store.getState().setProgress(createDefaultProgress());
    store.getState().applyTranscript(transcript({ segments: [] }));

    expect(store.getState().status).toBe('manual');
    expect(store.getState().failure).toBe('empty-track');
  });
});

describe('manual A/B fallback', () => {
  it('starts a usable draft around the current time when captions fail', () => {
    const store = createRiffStore();
    store.getState().applyVideoState(videoState({ currentTime: 20, duration: 60 }));
    store.getState().setProgress(createDefaultProgress());
    store.getState().applyTranscriptFailure('no-captions');

    const state = store.getState();
    expect(state.status).toBe('manual');
    expect(state.failure).toBe('no-captions');
    expect(state.rangeSource).toBe('manual');
    expect(state.manualDraft).toEqual({ aMs: 20_000, bMs: 25_000 });
    expect(selectLoopRange(state)).toEqual({
      id: 'manual_20000_25000',
      startMs: 20_000,
      endMs: 25_000,
      source: 'manual',
    });
  });

  it('still offers manual A/B for blocked and login-required videos', () => {
    const store = createRiffStore();
    store.getState().applyVideoState(videoState());
    store.getState().setProgress(createDefaultProgress());

    for (const reason of ['blocked', 'login-required'] as const) {
      store.getState().applyTranscriptFailure(reason);
      expect(store.getState().status).toBe('manual');
      expect(store.getState().failure).toBe(reason);
      expect(transcriptFailureCopy(reason).description).toContain('A/B');
    }
  });

  it('keeps live videos out of manual mode', () => {
    const store = createRiffStore();
    store.getState().applyVideoState(videoState());
    store.getState().setProgress(createDefaultProgress());
    store.getState().applyTranscriptFailure('live-unsupported');

    expect(store.getState().status).toBe('live-unsupported');
    expect(store.getState().manualDraft).toEqual({ aMs: null, bMs: null });
    expect(selectLoopRange(store.getState())).toBeNull();
  });

  it('moves and nudges points without breaking the 500ms span', () => {
    const store = createRiffStore();
    store.getState().applyVideoState(videoState({ currentTime: 20, duration: 60 }));
    store.getState().applyTranscriptFailure('no-captions');

    store.getState().setManualPoint('a', 26_000);
    expect(store.getState().manualDraft).toEqual({ aMs: 26_000, bMs: 26_500 });

    store.getState().nudgeManualPoint('a', -100);
    expect(store.getState().manualDraft).toEqual({ aMs: 25_900, bMs: 26_500 });
  });

  it('rejects a manual loop with a missing or too-short draft', () => {
    const store = readyStore();
    store.getState().setManualPoint('a', 1000);
    store.getState().setManualPoint('b', 1200);

    expect(store.getState().manualDraft.bMs).toBe(1500);
    expect(selectLoopRange(store.getState())).not.toBeNull();

    store.getState().setManualPoint('a', null);
    expect(selectLoopRange(store.getState())).toBeNull();
  });
});

describe('riff selection and saved marks', () => {
  it('persists the active segment id into Progress', () => {
    const store = readyStore();
    store.getState().selectRiff('seg_6000');

    expect(store.getState().activeSegmentId).toBe('seg_6000');
    expect(store.getState().rangeSource).toBe('segment');
    expect(store.getState().progress.activeSegmentId).toBe('seg_6000');
  });

  it('ignores a segment that is not in the transcript', () => {
    const store = readyStore();
    store.getState().selectRiff('seg_999999');

    expect(store.getState().activeSegmentId).toBe('seg_1000');
  });

  it('adds, dedupes, selects and removes loop marks', () => {
    const store = readyStore();
    store.getState().setManualPoint('a', 2000);
    store.getState().setManualPoint('b', 4000);

    store.getState().addLoopMark({ id: 'mark_2000_4000', startMs: 2000, endMs: 4000 });
    expect(store.getState().progress.loopMarks).toHaveLength(1);
    expect(store.getState().activeMarkId).toBe('mark_2000_4000');

    store
      .getState()
      .addLoopMark({ id: 'duplicate', startMs: 2000, endMs: 4000, label: 'again' });
    expect(store.getState().progress.loopMarks).toHaveLength(1);
    expect(store.getState().progress.loopMarks[0]?.id).toBe('mark_2000_4000');
    expect(store.getState().progress.loopMarks[0]?.label).toBe('again');

    store.getState().selectLoopMark('mark_2000_4000');
    expect(store.getState().manualDraft).toEqual({ aMs: 2000, bMs: 4000 });

    store.getState().removeLoopMark('mark_2000_4000');
    expect(store.getState().progress.loopMarks).toHaveLength(0);
    expect(store.getState().activeMarkId).toBeNull();
  });

  it('rejects marks shorter than the minimum span', () => {
    const store = readyStore();
    store.getState().addLoopMark({ id: 'short', startMs: 2000, endMs: 2200 });

    expect(store.getState().progress.loopMarks).toHaveLength(0);
  });
});

describe('progress derivation', () => {
  it('counts riffs with at least one attempt, not good status', () => {
    const progress = progressWith({
      riffState: {
        seg_1000: {
          status: 'again',
          repeats: 3,
          attempts: 2,
          goodCount: 0,
          lastAt: 1,
        },
        seg_6000: {
          status: 'good',
          repeats: 3,
          attempts: 0,
          goodCount: 0,
          lastAt: 1,
        },
      },
    });

    expect(countPracticed(progress, SEGMENTS)).toBe(1);
  });

  it('reconciles activeSegmentId when progress is restored', () => {
    const store = readyStore();
    store.getState().setProgress(progressWith({ activeSegmentId: 'seg_6000' }));
    expect(store.getState().activeSegmentId).toBe('seg_6000');

    store.getState().setProgress(progressWith({ activeSegmentId: 'seg_nope' }));
    expect(store.getState().activeSegmentId).toBe('seg_1000');
  });

  it('records attempts only through the reserved #9 action', () => {
    const store = readyStore();
    store.getState().recordRiffStatus('seg_1000', 'good');
    expect(store.getState().progress.riffState.seg_1000).toMatchObject({
      status: 'good',
      attempts: 1,
      goodCount: 1,
    });

    store.getState().recordRiffStatus('seg_1000', 'again');
    expect(store.getState().progress.riffState.seg_1000).toMatchObject({
      status: 'again',
      attempts: 2,
      goodCount: 1,
    });
  });
});

describe('manual point refresh', () => {
  it('accepts a fresh clock only for the same tab and video', () => {
    expect(
      freshPointMs(videoState({ currentTime: 12.345 }), {
        tabId: 7,
        videoId: VIDEO_ID,
      }),
    ).toBe(12_345);
    expect(
      freshPointMs(videoState({ tabId: 8 }), { tabId: 7, videoId: VIDEO_ID }),
    ).toBeNull();
    expect(
      freshPointMs(videoState({ videoId: NEXT_VIDEO_ID }), {
        tabId: 7,
        videoId: VIDEO_ID,
      }),
    ).toBeNull();
    expect(
      freshPointMs(videoState({ hasVideo: false, videoId: null }), {
        tabId: 7,
        videoId: VIDEO_ID,
      }),
    ).toBeNull();
  });
});

describe('loop setting rules', () => {
  it('clamps repeats to 1..9 and rounds', () => {
    expect(clampRepeats(0)).toBe(1);
    expect(clampRepeats(4.6)).toBe(5);
    expect(clampRepeats(12)).toBe(9);
    expect(clampRepeats(Number.NaN)).toBeNull();
  });

  it('clamps rate to 0.5..2.0 in steps of 0.05', () => {
    expect(clampRate(0.2)).toBe(0.5);
    expect(clampRate(1.234)).toBe(1.25);
    expect(clampRate(2.4)).toBe(2);
    expect(clampRate(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('derives the next rating state from the previous attempt', () => {
    const first = nextRiffState(undefined, 'good', 3, 1000);
    expect(first).toEqual({
      status: 'good',
      repeats: 3,
      attempts: 1,
      goodCount: 1,
      lastAt: 1000,
    });

    const second = nextRiffState(first, 'again', 5, 2000);
    expect(second).toEqual({
      status: 'again',
      repeats: 5,
      attempts: 2,
      goodCount: 1,
      lastAt: 2000,
    });
  });
});

describe('take 2 and A/B/A guards', () => {
  const take2Base = {
    recorderActive: false,
    abaRunning: false,
    drillPhase: 'reviewing' as const,
    reviewed: true,
    rating: null,
    take: 1 as const,
    takeCount: 1,
  };

  it('allows take 2 only while the pair is idle and take 1 is unreviewed', () => {
    expect(canStartTake2(take2Base)).toBe(true);
    expect(canStartTake2({ ...take2Base, abaRunning: true })).toBe(false);
    expect(canStartTake2({ ...take2Base, recorderActive: true })).toBe(false);
    expect(canStartTake2({ ...take2Base, rating: 'good' as const })).toBe(false);
    expect(canStartTake2({ ...take2Base, take: 2 as const })).toBe(false);
    expect(canStartTake2({ ...take2Base, takeCount: 2 })).toBe(false);
    expect(canStartTake2({ ...take2Base, reviewed: false })).toBe(false);
    expect(
      canStartTake2({ ...take2Base, drillPhase: 'recording' as const }),
    ).toBe(false);
  });

  it('turns the selected reason tags into the retry hint', () => {
    expect(retryFocusHint([])).toContain('Chọn điểm');
    expect(retryFocusHint(['ending', 'linking'])).toBe(
      'Luyện lại tập trung: Đuôi, Nối.',
    );
  });
});

describe('transport record guard', () => {
  const base = {
    controlsDisabled: false,
    hasRange: true,
    recorderActive: false,
    abaRunning: false,
    micBlocked: false,
    drillPhase: 'recording' as const,
    recordingStarted: false,
    resumePhase: null,
  };

  it('arms take 1 only after the loop hands over', () => {
    expect(canStartRecording(base)).toBe(true);
    expect(canStartRecording({ ...base, recordingStarted: true })).toBe(false);
    expect(canStartRecording({ ...base, drillPhase: 'reviewing' as const })).toBe(
      false,
    );
    expect(canStartRecording({ ...base, drillPhase: 'idle' as const })).toBe(false);
  });

  it('never starts a take while A/B/A owns playback', () => {
    expect(canStartRecording({ ...base, abaRunning: true })).toBe(false);
    expect(
      canStartRecording({
        ...base,
        drillPhase: 'take2' as const,
        abaRunning: true,
      }),
    ).toBe(false);
    expect(
      canStartRecording({
        ...base,
        drillPhase: 'error' as const,
        resumePhase: 'take2' as const,
        abaRunning: true,
      }),
    ).toBe(false);
  });

  it('allows the take-2 arm and a re-armed failure once the pair is idle', () => {
    expect(canStartRecording({ ...base, drillPhase: 'take2' as const })).toBe(true);
    expect(
      canStartRecording({
        ...base,
        drillPhase: 'error' as const,
        resumePhase: 'recording' as const,
      }),
    ).toBe(true);
    expect(
      canStartRecording({
        ...base,
        drillPhase: 'error' as const,
        resumePhase: 'take2' as const,
      }),
    ).toBe(true);
    expect(
      canStartRecording({
        ...base,
        drillPhase: 'error' as const,
        resumePhase: 'recording' as const,
        micBlocked: true,
      }),
    ).toBe(false);
    expect(
      canStartRecording({
        ...base,
        drillPhase: 'error' as const,
        resumePhase: null,
      }),
    ).toBe(false);
  });

  it('stays off without a range, a free recorder, or enabled controls', () => {
    expect(canStartRecording({ ...base, hasRange: false })).toBe(false);
    expect(canStartRecording({ ...base, recorderActive: true })).toBe(false);
    expect(canStartRecording({ ...base, controlsDisabled: true })).toBe(false);
  });
});

describe('transcript load deferral', () => {
  it('never starts a load while an ad is playing', () => {
    const base = {
      reset: true,
      hasVideo: true,
      videoId: VIDEO_ID,
      isLive: false,
      isAd: false,
    };

    expect(shouldLoadVideoNow(base)).toBe(true);
    expect(shouldLoadVideoNow({ ...base, isAd: true })).toBe(false);
    expect(shouldLoadVideoNow({ ...base, isLive: true })).toBe(false);
    expect(shouldLoadVideoNow({ ...base, hasVideo: false })).toBe(false);
    expect(shouldLoadVideoNow({ ...base, videoId: null })).toBe(false);
    expect(shouldLoadVideoNow({ ...base, reset: false })).toBe(false);
  });

  it('recovers only a still-deferred transcript load after the ad', () => {
    const afterAd = {
      wasAd: true,
      isAd: false,
      videoId: VIDEO_ID,
      isLive: false,
      status: 'loading' as const,
      transcriptLoading: true,
      segments: null,
    };

    expect(shouldLoadAfterAd(afterAd)).toBe(true);
    expect(
      shouldLoadAfterAd({ ...afterAd, transcriptLoading: false }),
    ).toBe(true);
    expect(shouldLoadAfterAd({ ...afterAd, wasAd: false })).toBe(false);
    expect(shouldLoadAfterAd({ ...afterAd, isAd: true })).toBe(false);
    expect(shouldLoadAfterAd({ ...afterAd, isLive: true })).toBe(false);
    expect(shouldLoadAfterAd({ ...afterAd, videoId: null })).toBe(false);
    expect(
      shouldLoadAfterAd({ ...afterAd, status: 'ready', segments: SEGMENTS }),
    ).toBe(false);
  });

  it('never reloads over the manual A/B fallback', () => {
    // A failed transcript leaves status `manual` with `segments:null`; the
    // ad clearing must not wipe the learner's A/B marks with a new load.
    const manual = {
      wasAd: true,
      isAd: false,
      videoId: VIDEO_ID,
      isLive: false,
      status: 'manual' as const,
      transcriptLoading: false,
      segments: null,
    };

    expect(shouldLoadAfterAd(manual)).toBe(false);
    expect(
      shouldLoadAfterAd({ ...manual, status: 'ready', segments: [] }),
    ).toBe(false);
  });
});

describe('cached transcript refresh', () => {
  it('plans cache-first load with a background refresh', () => {
    expect(planTranscriptLoad(CACHED_RECORD)).toEqual({
      mode: 'cache',
      record: CACHED_RECORD,
    });
    expect(planTranscriptLoad(null)).toEqual({ mode: 'fetch' });
  });

  it('applies a fresh transcript over the cached view', () => {
    const store = createRiffStore();
    store.getState().applyVideoState(videoState());
    store.getState().setProgress(createDefaultProgress());
    store.getState().applyCachedTranscript(CACHED_RECORD);

    expect(store.getState().status).toBe('ready');
    expect(store.getState().segments).toEqual(SEGMENTS);

    const fresh = [{ id: 'seg_1000', startMs: 1000, endMs: 3000, text: 'fresh text' }];
    store.getState().applyTranscript(transcript({ segments: fresh }));

    expect(store.getState().segments).toEqual(fresh);
    expect(store.getState().status).toBe('ready');
  });
});

describe('loop events and copy', () => {
  it('applies loop phases and stops to idle', () => {
    const store = readyStore();
    store.getState().applyLoopEvent({
      type: 'LOOP_PHASE',
      phase: 'gap',
      repeatIndex: 2,
      repeats: 3,
    });
    expect(store.getState().loopPhase).toBe('gap');
    expect(store.getState().loopRepeatIndex).toBe(2);
    expect(store.getState().loopRepeats).toBe(3);

    store.getState().applyLoopEvent({ type: 'LOOP_STOPPED', reason: 'hidden' });
    expect(store.getState().loopPhase).toBe('idle');
  });

  it('maps stop reasons and command errors to Vietnamese copy', () => {
    expect(loopStoppedMessage('user')).toBeNull();
    expect(loopStoppedMessage('hidden')).toContain('Tab bị ẩn');
    expect(loopStoppedMessage('ad')).toContain('quảng cáo');
    expect(loopStoppedMessage('autoplay-blocked')).toContain('tự phát');
    expect(commandErrorMessage('ad')).toContain('quảng cáo');
    expect(commandErrorMessage('invalid-riff')).toContain('riff');
  });

  it('counts completed loops without resetting on a video change', () => {
    const store = readyStore();
    expect(store.getState().loopDoneCount).toBe(0);

    store.getState().applyLoopEvent({
      type: 'LOOP_PHASE',
      phase: 'done',
      repeatIndex: 3,
      repeats: 3,
    });
    store.getState().applyLoopEvent({
      type: 'LOOP_PHASE',
      phase: 'done',
      repeatIndex: 1,
      repeats: 1,
    });
    expect(store.getState().loopDoneCount).toBe(2);

    store.getState().applyVideoState(videoState({ videoId: NEXT_VIDEO_ID }));
    expect(store.getState().loopDoneCount).toBe(2);
  });
});

describe('riff navigation helpers', () => {
  it('picks the next segment id without wrapping past the end', () => {
    expect(nextSegmentId(SEGMENTS, 'seg_1000')).toBe('seg_6000');
    expect(nextSegmentId(SEGMENTS, 'seg_6000')).toBeNull();
    expect(nextSegmentId(SEGMENTS, null)).toBe('seg_1000');
    expect(nextSegmentId([], 'seg_1000')).toBeNull();
    expect(nextSegmentId(null, 'seg_1000')).toBeNull();
  });

  it('renders cue hints and reason-tag labels in Vietnamese', () => {
    expect(CUE_TAG_LABELS).toEqual({
      ending: 'Đuôi',
      stress: 'Trọng âm',
      linking: 'Nối',
    });
    expect(cueHint({ kind: 'ending', target: 'runs' })).toBe(
      'Nghe kỹ đuôi của “runs”.',
    );
    expect(cueHint({ kind: 'stress', target: 'banana' })).toBe(
      'Nghe kỹ trọng âm ở “banana”.',
    );
    expect(cueHint({ kind: 'linking', target: 'go on' })).toBe(
      'Nghe kỹ chỗ nối “go on”.',
    );
    expect(cueHint(null)).toBeNull();
  });
});
