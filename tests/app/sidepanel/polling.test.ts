import { describe, expect, it } from 'vitest';

import {
  ACTIVE_POLL_MS,
  HIDDEN_TAB_POLL_MS,
  PAUSED_POLL_MS,
  videoPollDelayMs,
} from '@/app/sidepanel/rules';

describe('videoPollDelayMs', () => {
  it('polls at the active cadence while the video plays in view', () => {
    expect(videoPollDelayMs({ paused: false, tabVisible: true })).toBe(
      ACTIVE_POLL_MS,
    );
  });

  it('backs off while the video is paused', () => {
    expect(videoPollDelayMs({ paused: true, tabVisible: true })).toBe(
      PAUSED_POLL_MS,
    );
  });

  it('backs off hardest when the YouTube tab is hidden', () => {
    expect(videoPollDelayMs({ paused: false, tabVisible: false })).toBe(
      HIDDEN_TAB_POLL_MS,
    );
    expect(videoPollDelayMs({ paused: true, tabVisible: false })).toBe(
      HIDDEN_TAB_POLL_MS,
    );
  });
});
