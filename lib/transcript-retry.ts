/**
 * Shared retry policy for transcript acquisition (design spec §6.5).
 *
 * A `FETCH_TRANSCRIPT` reply can fail for two very different reasons:
 * a definitive transcript answer (no captions, live, blocked) or a transient
 * transport/parse problem. The side panel and the standalone page-subtitle
 * strip must retry only the transient set; retrying a permanent failure would
 * hammer the tab for every uncaptioned video.
 */

import type { TranscriptFailureReason } from './messages';

/** Failures worth another attempt; the next fetch can plausibly succeed. */
const TRANSIENT_TRANSCRIPT_FAILURES: ReadonlySet<TranscriptFailureReason> =
  new Set(['empty-track', 'parse-failed', 'fetch-failed']);

export function isTransientTranscriptFailure(
  reason: TranscriptFailureReason,
): boolean {
  return TRANSIENT_TRANSCRIPT_FAILURES.has(reason);
}
