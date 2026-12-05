/** Shared message/transcript contract (design spec §5, §9). Pure types only. */

import type { LoopStopReason } from './loop';
export type { LoopStopReason };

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
  /** The requested video is not the one in the resolved tab (no `<video>`). */
  | 'no-video'
  | 'blocked'
  | 'login-required'
  | 'live-unsupported'
  | 'empty-track'
  | 'parse-failed'
  | 'fetch-failed'
  /** The English track cannot be translated (`isTranslatable === false`). */
  | 'not-translatable';

export type TranscriptResult =
  | {
      ok: true;
      videoId: string;
      title: string;
      channel: string;
      durationMs: number;
      thumbnailUrl: string;
      track: TranscriptTrackKind;
      /** BCP-47 language of the chosen track, e.g. `en`, `en-US`. */
      lang: string;
      /**
       * True when the cues came from YouTube's `tlang` auto-translation rather
       * than an existing caption track. Older content scripts may omit it.
       */
      translated?: boolean;
      format: TranscriptFormat;
      segments: Segment[];
      parserVersion: number;
    }
  | {
      ok: false;
      reason: TranscriptFailureReason;
    };

/** Live player state read straight from `#movie_player video` (design spec §5). */
export type VideoState = {
  /** Filled in by the background router; only it knows the sender's tab id. */
  tabId: number;
  videoId: string | null;
  currentTime: number;
  duration: number;
  paused: boolean;
  hasVideo: boolean;
  isLive: boolean;
  isAd: boolean;
  /** The YouTube tab itself is foreground; a hidden tab can skip fast polls. */
  tabVisible: boolean;
};

/**
 * What the content script can answer: it never knows its own tab id, so the
 * router adds `tabId` on the way back (design spec §5).
 */
export type ContentVideoState = Omit<VideoState, 'tabId'>;

/** Background router failures the side panel can render (design spec §4.2, §5). */
export type RouteErrorCode =
  | 'no-youtube-tab'
  /** The tab is YouTube, but the in-page panel only exists on `/watch`. */
  | 'not-watch-page'
  | 'content-unavailable'
  | 'invalid-message'
  | 'route-failed';

export type RouteError = { ok: false; error: RouteErrorCode };

/**
 * Why the mic-permission page could not open the microphone (design spec
 * §8.1). Denied needs the site-settings deep link; not-found needs hardware;
 * failed is a retryable device error.
 */
export type MicPermissionFailureReason = 'denied' | 'not-found' | 'failed';

/**
 * `mic-permission.html` → side panel broadcasts. These are extension-page
 * messages, not routed commands: the background recognizes and ignores them.
 */
export type MicPermissionMessage =
  | { type: 'MIC_PERMISSION_GRANTED' }
  | { type: 'MIC_PERMISSION_DENIED'; reason: MicPermissionFailureReason };

/** Content script acknowledgement for `PLAY_RIFF` / `STOP` / `SET_RATE` / `SEEK_TO`. */
export type CommandResponse = { ok: true } | { ok: false; error: string };

/** What the background router resolves any side-panel command to. */
export type RouteResponse =
  | VideoState
  | TranscriptResult
  | CommandResponse
  | RouteError;

/** Side panel / background → content script commands (design spec §5). */
export type Msg =
  | { type: 'GET_VIDEO_STATE'; tabId?: number }
  | {
      type: 'PLAY_RIFF';
      tabId?: number;
      startMs: number;
      endMs: number;
      rate: number;
      /** 1..9; the v1.2 side panel always sends 1 (one-shot riff). */
      repeats: number;
      /** Time for the learner to speak; v1.2 sends 0. */
      gapMs: number;
    }
  | { type: 'STOP'; tabId?: number }
  | { type: 'SET_RATE'; tabId?: number; rate: number }
  | {
      /** Xem mode: jump the video clock without starting a riff loop. */
      type: 'SEEK_TO';
      tabId?: number;
      timeMs: number;
      /** Defaults to true so a click on a sentence resumes playback. */
      play?: boolean;
    }
  | {
      type: 'FETCH_TRANSCRIPT';
      tabId?: number;
      videoId: string;
      /** v1.2 asks YouTube for translated captions; English stays the default. */
      translateTo?: 'vi';
      /** v1.14: use an existing VI track before `tlang=vi` auto-translation. */
      preferNativeVi?: boolean;
    }
  /**
   * v1.24: mount the in-page host. Only an explicit open counts; the content
   * script re-checks the stored surface and `/watch`, and a routed open is
   * never an auto-mount.
   */
  | { type: 'OPEN_IN_PAGE_PANEL'; tabId?: number }
  /** v1.24: unmount the host; leave the remembered surface and width alone. */
  | { type: 'CLOSE_IN_PAGE_PANEL'; tabId?: number };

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
