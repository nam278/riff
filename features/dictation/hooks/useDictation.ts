/**
 * Per-video Nghe chép sessions in panel memory (v1.10, issue #48).
 *
 * One session per video in an LRU map capped at 10, mirroring `/btw`:
 * switching videos swaps sessions, switching to Xem/Luyện preserves them, and
 * closing the panel drops them. The hook owns one-pass auto-play, replay, the
 * local 0.75x/1x rate and previous/next/skip; it never touches the
 * drill/recorder path, `useRiffStore.state.rate` or storage.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';

import {
  DEFAULT_DICTATION_RATE,
  createDictationSession,
  dictationCurrentIndex,
  dictationEntry,
  dictationSkippedIds,
  moveDictation,
  selectDictationSegment,
  setDictationRate,
  skipDictationSegment,
  writeDictationSession,
  type DictationRate,
  type DictationSession,
} from '@/lib/dictation';
import type { Segment } from '@/lib/messages';

export type DictationController = {
  /** Null until the video has a transcript and the mode has created a session. */
  session: DictationSession | null;
  currentSegment: Segment | null;
  currentIndex: number;
  total: number;
  skippedIds: ReadonlySet<string>;
  skipped: boolean;
  rate: DictationRate;
  canPrevious: boolean;
  canNext: boolean;
  /** Replay the current sentence once, without changing the saved rate. */
  play: () => void;
  /** Enter a sentence from the queue and play it once. */
  select: (segmentId: string) => void;
  next: () => void;
  previous: () => void;
  skip: () => void;
  setRate: (rate: DictationRate) => void;
};

export type UseDictationInput = {
  /** True only while Nghe chép is the active practice mode. */
  active: boolean;
  videoId: string | null;
  segments: Segment[] | null;
  activeSegmentId: string | null;
  /** One-pass playback with an optional rate override (never the saved rate). */
  playRangeOnce: (
    startMs: number,
    endMs: number,
    rateOverride?: number,
  ) => Promise<boolean>;
};

const NO_VIDEO_KEY = 'no-video';
const EMPTY_SKIPPED: ReadonlySet<string> = new Set();

export function useDictation(input: UseDictationInput): DictationController {
  const { active, activeSegmentId, playRangeOnce, segments, videoId } = input;
  const videoKey = videoId ?? NO_VIDEO_KEY;
  const sessionsRef = useRef<Map<string, DictationSession>>(new Map());
  const autoPlayedRef = useRef<string | null>(null);
  const [, bump] = useReducer((version: number) => version + 1, 0);

  const stored = sessionsRef.current.get(videoKey) ?? null;
  // Render the first frame with the same session the effect is about to store,
  // so the queue does not flash a loading state after a mode switch.
  const session =
    stored ??
    (active && segments !== null && segments.length > 0
      ? createDictationSession(segments, activeSegmentId)
      : null);

  const writeSession = useCallback(
    (key: string, next: DictationSession) => {
      sessionsRef.current = writeDictationSession(
        sessionsRef.current,
        key,
        next,
      );
      bump();
    },
    [bump],
  );

  const playCurrent = useCallback(
    (target: DictationSession, list: Segment[]) => {
      if (!active || target.currentSegmentId === null) {
        return;
      }
      const index = dictationCurrentIndex(target, list);
      const segment =
        list.find((item) => item.id === target.currentSegmentId) ??
        (index >= 0 ? list[index] : undefined);
      if (!segment) {
        return;
      }
      void playRangeOnce(segment.startMs, segment.endMs, target.rate);
    },
    [active, playRangeOnce],
  );

  /**
   * Entering Nghe chép (including after a video switch or a persisted-mode
   * load) starts at the active/first sentence and plays exactly one pass.
   * Re-entering resumes the existing session at its current sentence.
   */
  useEffect(() => {
    if (!active) {
      autoPlayedRef.current = null;
      return;
    }
    if (segments === null || segments.length === 0) {
      return;
    }

    let target = sessionsRef.current.get(videoKey) ?? null;
    if (target === null) {
      target = createDictationSession(segments, activeSegmentId);
      sessionsRef.current = writeDictationSession(
        sessionsRef.current,
        videoKey,
        target,
      );
      bump();
    }
    if (target.currentSegmentId === null) {
      return;
    }

    const playKey = `${videoKey}|${target.currentSegmentId}`;
    if (autoPlayedRef.current === playKey) {
      return;
    }
    autoPlayedRef.current = playKey;
    playCurrent(target, segments);
  }, [active, activeSegmentId, bump, playCurrent, segments, videoKey]);

  const play = useCallback(() => {
    if (!active || segments === null || session === null) {
      return;
    }
    autoPlayedRef.current = `${videoKey}|${session.currentSegmentId}`;
    playCurrent(session, segments);
  }, [active, playCurrent, segments, session, videoKey]);

  const select = useCallback(
    (segmentId: string) => {
      if (!active || segments === null || session === null) {
        return;
      }
      const next = selectDictationSegment(session, segmentId, segments);
      if (next !== session) {
        writeSession(videoKey, next);
      }
      // A row click replays the sentence even when it is already current.
      autoPlayedRef.current = `${videoKey}|${next.currentSegmentId}`;
      playCurrent(next, segments);
    },
    [active, playCurrent, segments, session, videoKey, writeSession],
  );

  const step = useCallback(
    (delta: -1 | 1) => {
      if (!active || segments === null || session === null) {
        return;
      }
      const next = moveDictation(session, segments, delta);
      autoPlayedRef.current = `${videoKey}|${next.currentSegmentId}`;
      if (next === session) {
        return;
      }
      writeSession(videoKey, next);
      playCurrent(next, segments);
    },
    [active, playCurrent, segments, session, videoKey, writeSession],
  );

  const next = useCallback(() => step(1), [step]);
  const previous = useCallback(() => step(-1), [step]);

  const skip = useCallback(() => {
    if (!active || segments === null || session === null) {
      return;
    }
    const next = skipDictationSegment(session, segments);
    writeSession(videoKey, next);
    autoPlayedRef.current = `${videoKey}|${next.currentSegmentId}`;
    // Skipping the last sentence marks it but has nowhere to advance to.
    if (next.currentSegmentId !== session.currentSegmentId) {
      playCurrent(next, segments);
    }
  }, [active, playCurrent, segments, session, videoKey, writeSession]);

  const setRate = useCallback(
    (rate: DictationRate) => {
      if (!active || session === null) {
        return;
      }
      const next = setDictationRate(session, rate);
      if (next !== session) {
        writeSession(videoKey, next);
      }
    },
    [active, session, videoKey, writeSession],
  );

  const currentIndex = dictationCurrentIndex(session, segments ?? []);
  const currentSegment =
    segments !== null && currentIndex >= 0
      ? (segments[currentIndex] ?? null)
      : null;
  const skippedIds = useMemo(
    () => (session ? dictationSkippedIds(session) : EMPTY_SKIPPED),
    [session],
  );
  const currentEntry =
    session && session.currentSegmentId !== null
      ? dictationEntry(session, session.currentSegmentId)
      : null;

  return {
    session,
    currentSegment,
    currentIndex,
    total: segments?.length ?? 0,
    skippedIds,
    skipped: currentEntry?.status === 'skipped',
    rate: session?.rate ?? DEFAULT_DICTATION_RATE,
    canPrevious: currentIndex > 0,
    canNext: currentIndex >= 0 && segments !== null && currentIndex < segments.length - 1,
    play,
    select,
    next,
    previous,
    skip,
    setRate,
  };
}
