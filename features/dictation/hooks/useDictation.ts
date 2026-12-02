/**
 * Per-video Nghe chép sessions in panel memory (v1.10, issue #48).
 *
 * One session per video in an LRU map capped at 10, mirroring `/btw`:
 * switching videos swaps sessions, switching to Xem/Luyện preserves them, and
 * closing the panel drops them. The hook owns one-pass auto-play, replay, the
 * local 0.75x/1x rate and previous/next/skip; it never touches the
 * drill/recorder path, `useRiffStore.state.rate` or storage.
 *
 * Playback is serialized: every request queues a STOP before its PLAY so a
 * pending Luyện ad resume or an older loop can never restart behind the new
 * pass, and a superseded request can never send a late STOP over a newer PLAY.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';

import {
  DEFAULT_DICTATION_RATE,
  checkDictationSegment,
  createDictationSession,
  dictationCheckedIds,
  dictationCurrentIndex,
  dictationDraft,
  dictationRevealedIds,
  dictationSkippedIds,
  dictationSummary,
  dictationWordCount,
  isDictationComplete,
  moveDictation,
  retryDictationSegment,
  revealDictationSegment,
  selectDictationSegment,
  setDictationDraft,
  setDictationIgnoreEdgeExtras,
  setDictationRate,
  skipDictationSegment,
  writeDictationSession,
  type DictationEntry,
  type DictationRate,
  type DictationSession,
  type DictationSummary,
} from '@/lib/dictation';
import type { Segment } from '@/lib/messages';

export type DictationController = {
  /** Null until the video has a transcript and the mode has created a session. */
  session: DictationSession | null;
  currentSegment: Segment | null;
  currentIndex: number;
  total: number;
  skippedIds: ReadonlySet<string>;
  checkedIds: ReadonlySet<string>;
  revealedIds: ReadonlySet<string>;
  skipped: boolean;
  entry: DictationEntry | null;
  /**
   * True when the current entry is checked or revealed, so its sentence may be
   * translated or looked up. Completion never closes it: the last answered
   * sentence stays visible beside the summary.
   */
  exposed: boolean;
  /** End-of-queue counts; revealed entries never contribute accuracy. */
  summary: DictationSummary;
  /** True once every current sentence has an entry. */
  complete: boolean;
  /** Current sentence's textarea draft (empty when untouched). */
  draft: string;
  /** Number of original words to type in the current sentence. */
  wordCount: number;
  rate: DictationRate;
  /**
   * Per-video tolerance for typed words past the sentence's leading/trailing
   * edge; on by default and panel-memory only. Applies to the next check/reveal.
   */
  ignoreEdgeExtras: boolean;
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
  setIgnoreEdgeExtras: (value: boolean) => void;
  /** Persist the current sentence's draft in panel memory. */
  updateDraft: (text: string) => void;
  /** Check the current sentence; empty input is a no-op. Stops audio. */
  check: () => void;
  /** Xem đáp án: mark revealed, stop audio and lock checking until Thử lại. */
  reveal: () => void;
  /** Thử lại: clear the entry and draft, then replay one pass. */
  retry: () => void;
  /** Làm lại từ đầu: fresh session at the first sentence, then one pass. */
  restart: () => void;
  /** Invalidate queued/in-flight playback before leaving the mode. */
  cancel: () => void;
};

export type UseDictationInput = {
  /** True only while Nghe chép is the active practice mode. */
  active: boolean;
  videoId: string | null;
  segments: Segment[] | null;
  /**
   * Sentence to start a *new* session at: the playing sentence, falling back
   * to the selected one. Existing sessions always resume their own id.
   */
  preferredSegmentId: string | null;
  /** One-pass playback with an optional rate override (never the saved rate). */
  playRangeOnce: (
    startMs: number,
    endMs: number,
    rateOverride?: number,
  ) => Promise<boolean>;
  /** Cancel old playback and any pending ad resume before a new pass. */
  stopRiff: () => Promise<void>;
  /** Apply a rate to the current audio without changing the saved Luyện rate. */
  setVideoRate: (rate: number) => void;
  /** True while an ad owns the player; auto-play retries when it clears. */
  isAd: boolean;
};

const NO_VIDEO_KEY = 'no-video';
const EMPTY_IDS: ReadonlySet<string> = new Set();
const EMPTY_ENTRIES: Readonly<Record<string, DictationEntry>> = {};

function resolveSegment(
  target: DictationSession,
  list: Segment[],
): Segment | null {
  if (target.currentSegmentId === null) {
    return null;
  }
  const index = dictationCurrentIndex(target, list);
  return (
    list.find((item) => item.id === target.currentSegmentId) ??
    (index >= 0 ? (list[index] ?? null) : null)
  );
}

export function useDictation(input: UseDictationInput): DictationController {
  const {
    active,
    isAd,
    playRangeOnce,
    preferredSegmentId,
    segments,
    setVideoRate,
    stopRiff,
    videoId,
  } = input;
  const videoKey = videoId ?? NO_VIDEO_KEY;
  const sessionsRef = useRef<Map<string, DictationSession>>(new Map());
  const autoPlayedRef = useRef<string | null>(null);
  const pendingPlayRef = useRef<string | null>(null);
  /** Monotonic request id; a newer request supersedes every older one. */
  const requestRef = useRef(0);
  /** Serialized STOP→PLAY chain. Tasks re-check the request id when they run. */
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const activeRef = useRef(active);
  activeRef.current = active;
  const lastVideoKeyRef = useRef(videoKey);
  const [, bump] = useReducer((version: number) => version + 1, 0);
  const [visibilityEpoch, setVisibilityEpoch] = useState(0);

  const stored = sessionsRef.current.get(videoKey) ?? null;
  // Render the first frame with the same session the effect is about to store,
  // so the queue does not flash a loading state after a mode switch.
  const session =
    stored ??
    (active && segments !== null && segments.length > 0
      ? createDictationSession(segments, preferredSegmentId)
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

  const cancel = useCallback(() => {
    requestRef.current += 1;
    pendingPlayRef.current = null;
    autoPlayedRef.current = null;
  }, []);

  /** Queue a task behind any earlier STOP/PLAY without blocking the caller. */
  const enqueue = useCallback((task: () => Promise<void>) => {
    const run = queueRef.current.then(task, task);
    queueRef.current = run.catch(() => {});
  }, []);

  /**
   * Stop any old playback (this also cancels a pending Luyện ad resume), then
   * play the requested sentence once. The key is marked only after PLAY
   * succeeds, so ad/hidden/autoplay failures retry from the activation effect.
   */
  const playSessionSegment = useCallback(
    (playKey: string, target: DictationSession, list: Segment[]) => {
      const segment = resolveSegment(target, list);
      if (!segment) {
        return;
      }

      const request = ++requestRef.current;
      pendingPlayRef.current = playKey;
      enqueue(async () => {
        if (request !== requestRef.current || !activeRef.current) {
          return;
        }
        try {
          await stopRiff();
          if (request !== requestRef.current || !activeRef.current) {
            return;
          }
          // A rate toggle may have landed while this request was queued; the
          // latest session rate is what the pass should use.
          const latest = sessionsRef.current.get(videoKey) ?? target;
          const ok = await playRangeOnce(
            segment.startMs,
            segment.endMs,
            latest.rate,
          );
          if (request !== requestRef.current) {
            return;
          }
          pendingPlayRef.current = null;
          autoPlayedRef.current = ok ? playKey : null;
        } catch {
          if (request === requestRef.current) {
            pendingPlayRef.current = null;
            autoPlayedRef.current = null;
          }
        }
      });
    },
    [enqueue, playRangeOnce, stopRiff, videoKey],
  );

  /** Cancel old playback even when there is nothing new to play yet (ad). */
  const stopPlayback = useCallback(() => {
    const request = ++requestRef.current;
    // This request supersedes any older PLAY, so it also owns the pending key.
    pendingPlayRef.current = null;
    enqueue(async () => {
      if (request !== requestRef.current || !activeRef.current) {
        return;
      }
      try {
        await stopRiff();
      } catch {
        // The next PLAY attempt sends its own STOP.
      }
    });
  }, [enqueue, stopRiff]);

  // A video switch is a hard boundary for in-flight playback; the session map
  // itself is preserved and the activation effect resumes the new video.
  useEffect(() => {
    if (lastVideoKeyRef.current === videoKey) {
      return;
    }
    lastVideoKeyRef.current = videoKey;
    cancel();
  }, [cancel, videoKey]);

  // Returning to a visible panel or activating the YouTube tab retries an
  // auto-play that failed while hidden.
  useEffect(() => {
    if (!active) {
      return;
    }
    const retry = () => {
      setVisibilityEpoch((epoch) => epoch + 1);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        retry();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    const tabs = typeof chrome === 'undefined' ? null : chrome.tabs;
    tabs?.onActivated?.addListener(retry);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      tabs?.onActivated?.removeListener(retry);
    };
  }, [active]);

  /**
   * Entering Nghe chép (including after a video switch or a persisted-mode
   * load) starts at the playing/active sentence and plays exactly one pass.
   * Re-entering resumes the existing session at its current sentence.
   */
  useEffect(() => {
    if (!active) {
      cancel();
      return;
    }
    if (segments === null || segments.length === 0) {
      return;
    }

    let target = sessionsRef.current.get(videoKey) ?? null;
    if (target === null) {
      target = createDictationSession(segments, preferredSegmentId);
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

    // A finished queue keeps its last card visible with the summary below.
    // Entering/resuming it must silence whatever the previous mode was playing,
    // but never start a new dictation pass behind the recap — and never stop a
    // replay or queue-row pass the learner explicitly asked for.
    if (isDictationComplete(target, segments)) {
      const quietKey = `complete|${playKey}`;
      if (
        autoPlayedRef.current !== quietKey &&
        autoPlayedRef.current !== playKey &&
        pendingPlayRef.current !== playKey
      ) {
        autoPlayedRef.current = quietKey;
        stopPlayback();
      }
      return;
    }

    // A checked/revealed sentence must never replay from the ad/visibility
    // retry effect; Thử lại is the only path that replays it automatically.
    // Still cancel old playback on entry/resume, but never kill an explicit
    // replay (Phát lại) that the learner started from the answered card.
    const status = target.entries[target.currentSegmentId]?.status;
    if (status === 'checked' || status === 'revealed') {
      if (
        autoPlayedRef.current !== playKey &&
        pendingPlayRef.current !== playKey
      ) {
        stopPlayback();
      }
      return;
    }

    if (
      autoPlayedRef.current === playKey ||
      pendingPlayRef.current === playKey
    ) {
      return;
    }
    if (isAd) {
      // Keep the key unmarked so the effect retries when the ad clears, but
      // still cancel the old loop and its pending ad resume now.
      stopPlayback();
      return;
    }
    playSessionSegment(playKey, target, segments);
  }, [
    active,
    bump,
    cancel,
    isAd,
    playSessionSegment,
    preferredSegmentId,
    segments,
    stopPlayback,
    videoKey,
    visibilityEpoch,
  ]);

  const play = useCallback(() => {
    if (!active || segments === null || session === null) {
      return;
    }
    playSessionSegment(
      `${videoKey}|${session.currentSegmentId}`,
      session,
      segments,
    );
  }, [active, playSessionSegment, segments, session, videoKey]);

  const updateDraft = useCallback(
    (text: string) => {
      if (!active || session === null) {
        return;
      }
      const segmentId = session.currentSegmentId;
      if (segmentId === null) {
        return;
      }
      const next = setDictationDraft(session, segmentId, text);
      if (next !== session) {
        writeSession(videoKey, next);
      }
    },
    [active, session, videoKey, writeSession],
  );

  /**
   * Resolve the sentence the card displays and a session whose current id
   * matches it. A stale transcript id (a refreshed transcript) is rebased onto
   * the displayed sentence before checking/retrying.
   */
  const resolveCurrentTarget = useCallback(() => {
    if (!active || segments === null || session === null) {
      return null;
    }
    const index = dictationCurrentIndex(session, segments);
    const segment = index >= 0 ? segments[index] : null;
    if (!segment) {
      return null;
    }
    const base =
      session.currentSegmentId === segment.id
        ? session
        : { ...session, currentSegmentId: segment.id };
    return { base, segment, list: segments };
  }, [active, segments, session]);

  const check = useCallback(() => {
    const target = resolveCurrentTarget();
    if (target === null) {
      return;
    }
    const { base, segment } = target;
    const typed = dictationDraft(base, segment.id);
    const next = checkDictationSegment(base, segment.id, segment.text, typed);
    if (next === base) {
      // Empty/punctuation-only input is a no-op: do not mark it checked.
      return;
    }
    writeSession(videoKey, next);
    // Checking ends the listening pass; the learner chooses when to replay.
    stopPlayback();
    autoPlayedRef.current = `${videoKey}|${segment.id}`;
  }, [resolveCurrentTarget, stopPlayback, videoKey, writeSession]);

  const reveal = useCallback(() => {
    const target = resolveCurrentTarget();
    if (target === null) {
      return;
    }
    const { base, segment } = target;
    const typed = dictationDraft(base, segment.id);
    const next = revealDictationSegment(
      base,
      segment.id,
      segment.text,
      typed,
    );
    if (next === base) {
      return;
    }
    writeSession(videoKey, next);
    // Revealing ends the pass; accuracy is excluded and checking is locked
    // until Thử lại, which owns the next automatic play.
    stopPlayback();
    autoPlayedRef.current = `${videoKey}|${segment.id}`;
  }, [resolveCurrentTarget, stopPlayback, videoKey, writeSession]);

  const retry = useCallback(() => {
    const target = resolveCurrentTarget();
    if (target === null) {
      return;
    }
    const { base, segment, list } = target;
    const next = retryDictationSegment(base, segment.id);
    if (next === base) {
      return;
    }
    writeSession(videoKey, next);
    const playKey = `${videoKey}|${segment.id}`;
    // Claim the auto-play key before the explicit pass so a retry effect can
    // never start a second one.
    autoPlayedRef.current = playKey;
    playSessionSegment(playKey, next, list);
  }, [playSessionSegment, resolveCurrentTarget, videoKey, writeSession]);

  const restart = useCallback(() => {
    if (!active || segments === null || segments.length === 0) {
      return;
    }
    const fresh = createDictationSession(segments, null);
    sessionsRef.current = writeDictationSession(
      sessionsRef.current,
      videoKey,
      fresh,
    );
    // A new session owns the summary's departure: invalidate everything that
    // was queued for the old one, then claim the first pass before playing.
    cancel();
    bump();
    if (fresh.currentSegmentId === null) {
      return;
    }
    const playKey = `${videoKey}|${fresh.currentSegmentId}`;
    autoPlayedRef.current = playKey;
    playSessionSegment(playKey, fresh, segments);
  }, [
    active,
    bump,
    cancel,
    playSessionSegment,
    segments,
    videoKey,
  ]);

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
      playSessionSegment(
        `${videoKey}|${next.currentSegmentId}`,
        next,
        segments,
      );
    },
    [active, playSessionSegment, segments, session, videoKey, writeSession],
  );

  const step = useCallback(
    (delta: -1 | 1) => {
      if (!active || segments === null || session === null) {
        return;
      }
      const next = moveDictation(session, segments, delta);
      if (next === session) {
        return;
      }
      writeSession(videoKey, next);
      playSessionSegment(
        `${videoKey}|${next.currentSegmentId}`,
        next,
        segments,
      );
    },
    [active, playSessionSegment, segments, session, videoKey, writeSession],
  );

  const next = useCallback(() => step(1), [step]);
  const previous = useCallback(() => step(-1), [step]);

  const skip = useCallback(() => {
    if (!active || segments === null || session === null) {
      return;
    }
    const next = skipDictationSegment(session, segments);
    writeSession(videoKey, next);
    // Skipping the last sentence marks it but has nowhere to advance to.
    if (next.currentSegmentId !== session.currentSegmentId) {
      playSessionSegment(
        `${videoKey}|${next.currentSegmentId}`,
        next,
        segments,
      );
    }
  }, [active, playSessionSegment, segments, session, videoKey, writeSession]);

  const setRate = useCallback(
    (rate: DictationRate) => {
      if (!active || session === null) {
        return;
      }
      const next = setDictationRate(session, rate);
      if (next === session) {
        return;
      }
      writeSession(videoKey, next);
      // The toggle affects the audio already playing; the saved Luyện rate is
      // untouched and the next pass reads the session rate.
      setVideoRate(rate);
    },
    [active, session, setVideoRate, videoKey, writeSession],
  );

  const setIgnoreEdgeExtras = useCallback(
    (value: boolean) => {
      if (!active || session === null) {
        return;
      }
      const next = setDictationIgnoreEdgeExtras(session, value);
      if (next === session) {
        return;
      }
      writeSession(videoKey, next);
    },
    [active, session, videoKey, writeSession],
  );

  const currentIndex = dictationCurrentIndex(session, segments ?? []);
  const currentSegment =
    segments !== null && currentIndex >= 0
      ? (segments[currentIndex] ?? null)
      : null;
  // A keystroke replaces the session (drafts) but keeps `entries` and
  // `drafts` object identity. Depend on those slices so typing does not
  // rebuild the concealed queue's id sets. (`onSelect` still changes with the
  // session, so SegmentList itself may re-render while typing.)
  const entries = session?.entries;
  const drafts = session?.drafts;
  const currentSegmentId = session?.currentSegmentId ?? null;
  const skippedIds = useMemo(
    () => (entries ? dictationSkippedIds({ entries }) : EMPTY_IDS),
    [entries],
  );
  const checkedIds = useMemo(
    () => (entries ? dictationCheckedIds({ entries }) : EMPTY_IDS),
    [entries],
  );
  const revealedIds = useMemo(
    () => (entries ? dictationRevealedIds({ entries }) : EMPTY_IDS),
    [entries],
  );
  const summary = useMemo(
    () =>
      dictationSummary(
        { entries: entries ?? EMPTY_ENTRIES },
        segments ?? [],
      ),
    [entries, segments],
  );
  const complete = useMemo(
    () =>
      isDictationComplete(
        { entries: entries ?? EMPTY_ENTRIES },
        segments ?? [],
      ),
    [entries, segments],
  );
  const currentEntry = useMemo(
    () => (currentSegmentId !== null ? (entries?.[currentSegmentId] ?? null) : null),
    [currentSegmentId, entries],
  );
  // Thử lại clears the answer so the learner can type again; only an answered
  // sentence may reach translation or lookup. Completion never closes it: the
  // last checked/revealed answer stays visible beside the summary.
  const exposed =
    currentEntry?.status === 'checked' || currentEntry?.status === 'revealed';
  const draft = useMemo(
    () =>
      currentSegmentId !== null
        ? (drafts?.[currentSegmentId] ?? '')
        : '',
    [currentSegmentId, drafts],
  );
  const wordCount = useMemo(
    () => (currentSegment ? dictationWordCount(currentSegment.text) : 0),
    [currentSegment],
  );

  return {
    session,
    currentSegment,
    currentIndex,
    total: segments?.length ?? 0,
    skippedIds,
    checkedIds,
    revealedIds,
    skipped: currentEntry?.status === 'skipped',
    entry: currentEntry,
    exposed,
    summary,
    complete,
    draft,
    wordCount,
    rate: session?.rate ?? DEFAULT_DICTATION_RATE,
    ignoreEdgeExtras: session?.ignoreEdgeExtras ?? true,
    canPrevious: currentIndex > 0,
    canNext: currentIndex >= 0 && segments !== null && currentIndex < segments.length - 1,
    play,
    select,
    next,
    previous,
    skip,
    setRate,
    setIgnoreEdgeExtras,
    updateDraft,
    check,
    reveal,
    retry,
    restart,
    cancel,
  };
}
