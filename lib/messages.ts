/** Shared message/transcript contract (design spec §5, §9). Pure types only. */

import type { LoopStopReason } from './loop';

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

/** Live player state read straight from `#movie_player video`. */
export type VideoState = {
  /** Filled in by the background router; the content script omits it. */
  tabId?: number;
  videoId: string | null;
  currentTime: number;
  duration: number;
  paused: boolean;
  hasVideo: boolean;
  isLive: boolean;
  isAd: boolean;
};

/** Side panel / background → content script commands (design spec §5). */
export type Msg =
  | { type: 'GET_VIDEO_STATE'; tabId?: number }
  | {
      type: 'PLAY_RIFF';
      tabId?: number;
      startMs: number;
      endMs: number;
      rate: number;
      repeats: number; // 1..9
      gapMs: number; // time for the learner to speak
    }
  | { type: 'STOP'; tabId?: number }
  | { type: 'SET_RATE'; tabId?: number; rate: number }
  | { type: 'FETCH_TRANSCRIPT'; tabId?: number; videoId: string };

/** Content script → side panel events (design spec §5). */
export type LoopEvent =
  | {
      type: 'LOOP_PHASE';
      phase: 'playing' | 'gap' | 'done';
      repeatIndex: number;
      repeats: number;
    }
  | { type: 'LOOP_STOPPED'; reason: LoopStopReason }
  | { type: 'VIDEO_CHANGED'; videoId: string | null };
