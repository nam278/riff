/** Shared message/transcript contract (design spec §5, §9). Pure types only. */

export type Segment = {
  id: string; // seg_<startMs>, stable across re-fetch
  startMs: number;
  endMs: number;
  text: string;
};

export type TranscriptTrackKind = 'manual' | 'asr';
export type TranscriptFormat = 'srv3' | 'json3';

export type TranscriptFailureReason =
  | 'no-captions'
  | 'blocked'
  | 'login-required'
  | 'live-unsupported'
  | 'empty-track'
  | 'parse-failed'
  | 'fetch-failed';

export type TranscriptResult =
  | {
      ok: true;
      videoId: string;
      title: string;
      channel: string;
      durationMs: number;
      thumbnailUrl: string;
      track: TranscriptTrackKind;
      format: TranscriptFormat;
      segments: Segment[];
      parserVersion: number;
    }
  | {
      ok: false;
      reason: TranscriptFailureReason;
    };
