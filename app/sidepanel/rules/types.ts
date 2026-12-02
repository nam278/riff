/**
 * Shared side-panel presentation types. Pure data only; no React, zustand or
 * Chrome imports.
 */

import type { TranscriptFormat, TranscriptTrackKind } from '@/lib/messages';

export type PanelStatus =
  | 'no-youtube-tab'
  | 'content-unavailable'
  | 'no-video'
  | 'live-unsupported'
  | 'loading'
  | 'ready'
  | 'manual'
  | 'error';

export type RangeSource = 'segment' | 'manual';

export type VideoMeta = {
  videoId: string;
  title: string;
  channel: string;
  durationMs: number;
  thumbnailUrl: string;
  track: TranscriptTrackKind;
  lang: string;
  format: TranscriptFormat;
  parserVersion: number;
};

export type ManualDraft = {
  aMs: number | null;
  bMs: number | null;
};

export type LoopRange = {
  id: string;
  startMs: number;
  endMs: number;
  source: RangeSource;
};
