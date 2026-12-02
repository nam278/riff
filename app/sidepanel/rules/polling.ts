/**
 * Video-clock poll cadence. The panel only needs a tight clock while the video
 * actually moves: a paused video or a background YouTube tab can back off hard
 * without making the UI feel stale.
 */

export const ACTIVE_POLL_MS = 1000;
export const PAUSED_POLL_MS = 2000;
export const HIDDEN_TAB_POLL_MS = 5000;
export const RETRY_POLL_MS = 1000;
export const PANEL_HIDDEN_POLL_MS = 5000;

export function videoPollDelayMs(input: {
  paused: boolean;
  tabVisible: boolean;
}): number {
  if (!input.tabVisible) {
    return HIDDEN_TAB_POLL_MS;
  }
  return input.paused ? PAUSED_POLL_MS : ACTIVE_POLL_MS;
}
