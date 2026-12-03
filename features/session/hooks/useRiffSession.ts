/**
 * Side-panel session orchestration (design spec §4.1, §4.3, §6, §7).
 *
 * Composes three concerns:
 *   - transcript/progress loading (cache-first + background refresh)
 *   - video-state polling and loop-event messages
 *   - playback commands and manual A/B marks
 *
 * The service worker owns no state, so every command carries the last resolved
 * `tabId`; the background re-validates it before routing.
 */

import { useMemo } from 'react';

import type { PracticeMode } from '@/lib/modes';

import { useRiffMarks } from './riff-session/use-riff-marks';
import { useRiffPlayback } from './riff-session/use-riff-playback';
import { useTranscriptLoader } from './riff-session/use-transcript-loader';
import { useVideoPolling } from './riff-session/use-video-polling';

export type RiffSession = {
  refresh: () => void;
  playRiff: () => Promise<void>;
  playRangeOnce: (
    startMs: number,
    endMs: number,
    rateOverride?: number,
  ) => Promise<boolean>;
  stopRiff: () => Promise<void>;
  stopLoopIfNeeded: () => Promise<void>;
  /** Select and persist a sentence without playing it (guided card). */
  focusRiff: (segmentId: string) => Promise<void>;
  selectRiff: (segmentId: string) => Promise<void>;
  /** Xem: select a sentence, persist it, then seek + play from its start. */
  seekToSegment: (segmentId: string) => Promise<void>;
  rateRiff: (riffId: string, rating: 'good' | 'again') => void;
  setRate: (rate: number) => void;
  commitRate: (rate: number) => void;
  /** Change the video rate without changing the saved riff-speed setting. */
  setVideoRate: (rate: number) => void;
  setPointA: () => Promise<void>;
  setPointB: () => Promise<void>;
  nudgePoint: (which: 'a' | 'b', deltaMs: number) => void;
  playManual: () => Promise<void>;
  saveMark: () => Promise<void>;
  selectMark: (markId: string) => Promise<void>;
  deleteMark: (markId: string) => Promise<void>;
};

export function useRiffSession(
  practiceMode: PracticeMode = 'watch',
): RiffSession {
  const { loadVideo } = useTranscriptLoader();
  const { refresh } = useVideoPolling(loadVideo, practiceMode);
  const playback = useRiffPlayback();
  const marks = useRiffMarks(playback);

  return useMemo(
    () => ({
      refresh,
      ...playback,
      ...marks,
      playManual: playback.playRiff,
    }),
    [marks, playback, refresh],
  );
}
