/**
 * "Nghe cặp" A/B/A playback (design spec §8.3).
 *
 * Order: original riff -> 400ms -> saved take -> 400ms -> original riff.
 * The original is played through the existing `PLAY_RIFF` path with
 * `repeats: 1, gapMs: 0`; completion is awaited through the store's monotonic
 * `loopDoneCount`, never guessed with a timer. The take uses a local <audio>
 * element, so nothing auto-plays before the learner presses the button.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  runAbaSequence,
  type AbaStage,
  type Take,
} from '../../../lib/recorder';
import { useRiffStore } from '@/app/sidepanel/store';

type UseAbaPlaybackOptions = {
  range: { startMs: number; endMs: number } | null;
  rate: number;
  take: Take | null;
  onDone: () => void;
  /** Stop any regular loop and wait for its completion to land. */
  stopLoop: () => Promise<void>;
  playRangeOnce: (startMs: number, endMs: number) => Promise<boolean>;
};

export type AbaController = {
  stage: AbaStage;
  running: boolean;
  error: string | null;
  play: () => Promise<void>;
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

export function useAbaPlayback(
  options: UseAbaPlaybackOptions,
): AbaController {
  const [stage, setStage] = useState<AbaStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const optionsRef = useRef(options);
  const runIdRef = useRef(0);
  const runningRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const cancel = useCallback(() => {
    runIdRef.current += 1;
    runningRef.current = false;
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
      // ABA original has not finished yet.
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

  const playTake = useCallback(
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

  const play = useCallback(async () => {
    const range = optionsRef.current.range;
    const take = optionsRef.current.take;
    if (!range || !take || stage !== 'idle' || runningRef.current) {
      return;
    }

    runningRef.current = true;
    const runId = (runIdRef.current += 1);
    setError(null);
    // Mark the pair as running before the first await: the stage used to stay
    // `idle` while `stopLoop` round-tripped, leaving rating and take 2 enabled.
    setStage('original');
    try {
      // A regular loop may still be running; stop it and let its completion
      // land before the pair captures its own baseline.
      await optionsRef.current.stopLoop();
      if (runId !== runIdRef.current) {
        return;
      }

      const played = await runAbaSequence({
        playOriginal: () => playOriginal(runId, range.startMs, range.endMs),
        playTake: () => playTake(runId, take),
        wait,
        onStage: setStage,
        onError: setError,
        cancelled: () => runId !== runIdRef.current,
      });

      if (played && runId === runIdRef.current) {
        optionsRef.current.onDone();
      }
    } finally {
      if (runId === runIdRef.current) {
        runningRef.current = false;
        setStage('idle');
      }
    }
  }, [playOriginal, playTake, stage]);

  return useMemo(
    () => ({
      stage,
      running: stage !== 'idle',
      error,
      play,
      cancel,
    }),
    [stage, error, play, cancel],
  );
}
