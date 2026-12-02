/**
 * Nghe chép session and queue rules (v1.10, issues #46/#48).
 *
 * A session lives in side-panel memory only: the current sentence, the local
 * 0.75x/1x rate and the per-sentence entry. Issues #49/#50 extend the entry
 * union with checked/revealed results and add drafts; nothing here touches
 * storage, Chrome or React.
 */

import { formatTime } from './format';
import type { Segment } from './messages';

export const DICTATION_RATES = [0.75, 1] as const;

export type DictationRate = (typeof DICTATION_RATES)[number];

export const DEFAULT_DICTATION_RATE: DictationRate = 1;

/** Sentences the learner has moved past with Bỏ qua. Never counted as done. */
export type DictationEntry = {
  status: 'skipped';
};

export type DictationSession = {
  currentSegmentId: string | null;
  /** Local to Nghe chép; the saved Luyện rate is never mutated. */
  rate: DictationRate;
  entries: Readonly<Record<string, DictationEntry>>;
};

export const MAX_DICTATION_SESSIONS = 10;

export function isDictationRate(value: unknown): value is DictationRate {
  return DICTATION_RATES.some((rate) => rate === value);
}

export function createDictationSession(
  segments: readonly Pick<Segment, 'id'>[],
  preferredSegmentId: string | null,
): DictationSession {
  const preferred =
    segments.find((segment) => segment.id === preferredSegmentId) ??
    segments[0];

  return {
    currentSegmentId: preferred?.id ?? null,
    rate: DEFAULT_DICTATION_RATE,
    entries: {},
  };
}

/**
 * Index of the session's sentence. A stale id (a refreshed transcript) falls
 * back to the first sentence instead of leaving the queue without a target.
 */
export function dictationCurrentIndex(
  session: DictationSession | null,
  segments: readonly Pick<Segment, 'id'>[],
): number {
  if (session === null || segments.length === 0) {
    return -1;
  }
  const index = segments.findIndex(
    (segment) => segment.id === session.currentSegmentId,
  );
  return index >= 0 ? index : 0;
}

export function dictationEntry(
  session: DictationSession,
  segmentId: string,
): DictationEntry | null {
  return session.entries[segmentId] ?? null;
}

export function dictationSkippedIds(
  session: DictationSession,
): ReadonlySet<string> {
  const skipped = new Set<string>();
  for (const [segmentId, entry] of Object.entries(session.entries)) {
    if (entry.status === 'skipped') {
      skipped.add(segmentId);
    }
  }
  return skipped;
}

export function selectDictationSegment(
  session: DictationSession,
  segmentId: string,
  segments: readonly Pick<Segment, 'id'>[],
): DictationSession {
  if (!segments.some((segment) => segment.id === segmentId)) {
    return session;
  }
  if (session.currentSegmentId === segmentId) {
    return session;
  }
  return { ...session, currentSegmentId: segmentId };
}

/** Move by `delta` without wrapping; a boundary keeps the same session. */
export function moveDictation(
  session: DictationSession,
  segments: readonly Pick<Segment, 'id'>[],
  delta: -1 | 1,
): DictationSession {
  const index = dictationCurrentIndex(session, segments);
  if (index < 0) {
    return {
      ...session,
      currentSegmentId: segments[0]?.id ?? null,
    };
  }

  const nextIndex = Math.min(
    segments.length - 1,
    Math.max(0, index + delta),
  );
  const target = segments[nextIndex];
  if (!target || target.id === session.currentSegmentId) {
    return session;
  }
  return { ...session, currentSegmentId: target.id };
}

/**
 * Mark the current sentence skipped and advance. Skipping the last sentence
 * keeps the queue there; it still is not counted as done.
 */
export function skipDictationSegment(
  session: DictationSession,
  segments: readonly Pick<Segment, 'id'>[],
): DictationSession {
  const index = dictationCurrentIndex(session, segments);
  const current = index >= 0 ? segments[index] : undefined;
  if (!current) {
    return session;
  }

  const target = segments[index + 1] ?? current;
  return {
    ...session,
    currentSegmentId: target.id,
    entries: {
      ...session.entries,
      [current.id]: { status: 'skipped' },
    },
  };
}

export function setDictationRate(
  session: DictationSession,
  rate: unknown,
): DictationSession {
  if (!isDictationRate(rate) || rate === session.rate) {
    return session;
  }
  return { ...session, rate };
}

/**
 * Concealed list label: sentence number, timestamp and skip state only. The
 * sentence text and translation must never reach the accessible name before
 * the learner checks or reveals the answer.
 */
export function dictationRowLabel(
  index: number,
  segment: Pick<Segment, 'startMs' | 'endMs'>,
  skipped = false,
): string {
  const range = `${formatTime(segment.startMs / 1000)} đến ${formatTime(
    segment.endMs / 1000,
  )}`;
  return `Câu ${index + 1}, ${range}${skipped ? ', đã bỏ qua' : ''}`;
}

/**
 * Insert or refresh one video's session, moving it to the newest slot and
 * evicting the oldest session above the cap. Mirrors the `/btw` LRU.
 */
export function writeDictationSession(
  store: ReadonlyMap<string, DictationSession>,
  videoKey: string,
  session: DictationSession,
): Map<string, DictationSession> {
  const next = new Map(store);
  next.delete(videoKey);
  next.set(videoKey, session);
  while (next.size > MAX_DICTATION_SESSIONS) {
    const oldest = next.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    next.delete(oldest);
  }
  return next;
}
