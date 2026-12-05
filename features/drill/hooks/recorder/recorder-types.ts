/**
 * Public recorder contracts. Kept separate from the hook so UI consumers can
 * import types without pulling the MediaRecorder implementation.
 */

import type { DrillEvent } from '@/lib/drill';
import type {
  MicPermissionState,
  RecorderError,
  RecorderStage,
  Take,
} from '@/lib/recorder';

export type UseRecorderOptions = {
  /** Riff length in media milliseconds; drives the auto-stop cap. */
  riffDurationMs: number;
  disabled: boolean;
  /**
   * v1.24: the host's `sidepanel.html?surface=in-page` iframe. Only there can
   * a page Permissions-Policy block the mic, so only there does the recorder
   * classify that separate failure.
   */
  inPageFrame: boolean;
  onDrillEvent: (event: DrillEvent) => void;
  onRecordingAborted: () => void;
  stopVideo: () => Promise<void>;
};

export type RecorderController = {
  stage: RecorderStage;
  elapsedMs: number;
  autoStopMs: number;
  error: RecorderError | null;
  takes: Take[];
  activeTake: Take | null;
  micPermission: MicPermissionState;
  micBlocked: boolean;
  /** Warning naming the actual take-stream settings; null when they matched. */
  audioWarning: string | null;
  active: boolean;
  capturing: boolean;
  canStop: boolean;
  start: () => Promise<void>;
  stop: () => void;
  reset: () => void;
  clearTakes: () => void;
  openSettings: () => void;
};
