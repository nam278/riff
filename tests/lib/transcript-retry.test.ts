import { describe, expect, it } from 'vitest';

import type { TranscriptFailureReason } from '@/lib/messages';
import { isTransientTranscriptFailure } from '@/lib/transcript-retry';

describe('transcript retry policy', () => {
  it('retries only transient acquisition failures', () => {
    const transient: TranscriptFailureReason[] = [
      'empty-track',
      'parse-failed',
      'fetch-failed',
    ];
    const final: TranscriptFailureReason[] = [
      'no-captions',
      'no-video',
      'blocked',
      'login-required',
      'live-unsupported',
      'not-translatable',
    ];

    for (const reason of transient) {
      expect(isTransientTranscriptFailure(reason)).toBe(true);
    }
    for (const reason of final) {
      expect(isTransientTranscriptFailure(reason)).toBe(false);
    }
  });
});
