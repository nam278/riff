/**
 * Drill playback owner (design spec §8.3, v1.18 guided card).
 *
 * Three commands share one audio source:
 *   - `playSequence` — original riff -> 400ms -> active take -> 400ms ->
 *     original riff. Completion is awaited through the store's monotonic
 *     `loopDoneCount`, never guessed with a timer.
 *   - `playTake` — the active take alone, so the learner can hear their own
 *     voice without replaying the original.
 *   - `cancel` — stop the take audio and invalidate any in-flight sequence.
 *
 * The take uses a local <audio> element, so nothing auto-plays before the
 * learner presses a button. `onTakeHeard` fires when the take finishes in
 * either command; the panel uses it to unlock the rating for the active take.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  runAbaSequence,
  type AbaStage,
  type Take,
} from '../../../lib/recorder';
import { useRiffStore } from '@/app/sidepanel/store';

import {
  playbackDecision,
  type DrillPlaybackOwner,
} from '../drill-playback-policy';

type UseDrillPlaybackOptions = {
  range: { startMs: number; endMs: number } | null;
  rate: number;
  take: Take | null;
  onTakeHeard: (takeId: number) => void;
  /** Stop any regular loop and wait for its completion to land. */
  stopLoop: () => Promise<void>;
  /** Stop the video unconditionally before a take-only playback. */
  stopRiff: () => Promise<void>;
  playRangeOnce: (startMs: number, endMs: number) => Promise<boolean>;
};

export type DrillPlaybackController = {
  stage: AbaStage;
  running: boolean;
  error: string | null;
  playSequence: () => Promise<void>;
  playTake: (take: Take) => Promise<void>;
  cancel: () => void;
};

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function waitForLoopDone(afterCount: number, timeoutMs: number): Promise<boolean> {
  if (useRiffStore.getState().loopDoneCount > afterCount) {
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    let unsubscribe = () => {};
    let timer = 0;

    const finish = (ok: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timer);
      unsubscribe();
      resolve(ok);
    };

    unsubscribe = useRiffStore.subscribe((state) => {
      if (state.loopDoneCount > afterCount) {
        finish(true);
      }
    });
    timer = window.setTimeout(() => finish(false), timeoutMs);
  });
}

export function useDrillPlayback(
  options: UseDrillPlaybackOptions,
): DrillPlaybackController {
  const [stage, setStage] = useState<AbaStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const optionsRef = useRef(options);
  const runIdRef = useRef(0);
  const runningRef = useRef(false);
  const ownerRef = useRef<DrillPlaybackOwner>('idle');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const cancel = useCallback(() => {
    runIdRef.current += 1;
    runningRef.current = false;
    ownerRef.current = 'idle';
    audioRef.current?.pause();
    audioRef.current = null;
    setError(null);
    setStage('idle');
  }, []);

  useEffect(() => cancel, [cancel]);

  const playOriginal = useCallback(
    async (runId: number, startMs: number, endMs: number): Promise<boolean> => {
      const started = await optionsRef.current.playRangeOnce(startMs, endMs);
      if (!started || runId !== runIdRef.current) {
        return false;
      }
      // Capture the baseline only after the command is acknowledged: a done
      // event queued by the previous loop is already counted here, and the
      // A/B/A original has not finished yet.
      const before = useRiffStore.getState().loopDoneCount;
      const rate = Number.isFinite(optionsRef.current.rate)
        ? Math.max(0.5, optionsRef.current.rate)
        : 1;
      const timeoutMs = Math.min(
        30_000,
        Math.max(5000, (endMs - startMs) / rate + 6000),
      );
      return waitForLoopDone(before, timeoutMs);
    },
    [],
  );

  const playTakeAudio = useCallback(
    (runId: number, take: Take): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = take.url;
        audioRef.current = audio;

        let settled = false;
        let timer = 0;
        const finish = (ok: boolean) => {
          if (settled) {
            return;
          }
          settled = true;
          window.clearTimeout(timer);
          audio.onended = null;
          audio.onerror = null;
          audio.pause();
          if (audioRef.current === audio) {
            audioRef.current = null;
          }
          resolve(ok && runId === runIdRef.current);
        };

        audio.onended = () => finish(true);
        audio.onerror = () => finish(false);
        timer = window.setTimeout(
          () => finish(false),
          Math.max(5000, take.durationMs + 6000),
        );
        void audio.play().catch(() => finish(false));
      });
    },
    [],
  );

  /** Play one take and unlock the rating for it when it ends. */
  const playTakeHeard = useCallback(
    async (runId: number, take: Take): Promise<boolean> => {
      const ok = await playTakeAudio(runId, take);
      if (ok && runId === runIdRef.current) {
        optionsRef.current.onTakeHeard(take.id);
      }
      return ok;
    },
    [playTakeAudio],
  );

  const playSequence = useCallback(async () => {
    const range = optionsRef.current.range;
    const take = optionsRef.current.take;
    if (!range || !take) {
      return;
    }

    const decision = playbackDecision(ownerRef.current, 'sequence');
    if (decision === 'ignore') {
      return;
    }
    if (decision === 'preempt') {
      cancel();
    }

    runningRef.current = true;
    ownerRef.current = 'sequence';
    const runId = (runIdRef.current += 1);
    setError(null);
    // Mark the pair as running before the first await: a regular loop may
    // still be stopping, and rating/take 2 must stay disabled during it.
    setStage('original');
    try {
      // A regular loop may still be running; stop it and let its completion
      // land before the pair captures its own baseline.
      await optionsRef.current.stopLoop();
      if (runId !== runIdRef.current) {
        return;
      }

      await runAbaSequence({
        playOriginal: () => playOriginal(runId, range.startMs, range.endMs),
        playTake: () => playTakeHeard(runId, take),
        wait,
        onStage: setStage,
        onError: setError,
        cancelled: () => runId !== runIdRef.current,
      });
    } finally {
      if (runId === runIdRef.current) {
        runningRef.current = false;
        ownerRef.current = 'idle';
        setStage('idle');
      }
    }
  }, [cancel, playOriginal, playTakeHeard]);

  const playTake = useCallback(
    async (take: Take) => {
      const decision = playbackDecision(ownerRef.current, 'take');
      if (decision === 'ignore') {
        return;
      }
      if (decision === 'preempt') {
        cancel();
      }

      runningRef.current = true;
      ownerRef.current = 'take';
      const runId = (runIdRef.current += 1);
      setError(null);
      setStage('take');
      try {
        // Stop the video unconditionally: `stopLoopIfNeeded` is a no-op while
        // a PLAY_RIFF response is still in flight, which can leave the sample
        // playing under the take.
        await optionsRef.current.stopRiff();
        if (runId !== runIdRef.current) {
          return;
        }

        const ok = await playTakeHeard(runId, take);
        if (!ok && runId === runIdRef.current) {
          setError('Không phát được bản ghi — thử lại.');
        }
      } finally {
        if (runId === runIdRef.current) {
          runningRef.current = false;
          ownerRef.current = 'idle';
          setStage('idle');
        }
      }
    },
    [cancel, playTakeHeard],
  );

  return useMemo(
    () => ({
      stage,
      running: stage !== 'idle',
      error,
      playSequence,
      playTake,
      cancel,
    }),
    [stage, error, playSequence, playTake, cancel],
  );
}
