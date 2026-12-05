import { describe, expect, it } from 'vitest';

import {
  CHECKING_TAB_GATE,
  IN_PAGE_CONTENT_UNAVAILABLE,
  IN_PAGE_NOT_WATCH_HINT,
  IN_PAGE_OPEN_FAILED,
  NO_ACTIVE_TAB_HINT,
  NO_YOUTUBE_TAB_HINT,
  SETTINGS_UNAVAILABLE_HINT,
  SIDE_PANEL_FAILED,
  SIDE_PANEL_UNSUPPORTED,
  SURFACE_NOT_SAVED_HINT,
  SURFACE_WRITE_FAILED,
  inPageButtonGate,
  inPageOpenConfirmed,
  inPageOpenErrorCopy,
  planInPageOpen,
  planSidePanelOpen,
} from '@/app/popup/rules';

const WATCH = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';

describe('inPageButtonGate', () => {
  it('enables only for a YouTube watch tab', () => {
    expect(inPageButtonGate({ id: 7, url: WATCH })).toEqual({
      enabled: true,
      hint: null,
    });
    expect(
      inPageButtonGate({
        id: 7,
        url: 'https://youtube.com/watch?v=aaaaaaaaaaa&t=90',
      }),
    ).toEqual({ enabled: true, hint: null });
  });

  it('explains a missing tab or an unreadable URL', () => {
    expect(inPageButtonGate(null)).toEqual({
      enabled: false,
      hint: NO_ACTIVE_TAB_HINT,
    });
    expect(inPageButtonGate({})).toEqual({
      enabled: false,
      hint: NO_ACTIVE_TAB_HINT,
    });
    expect(inPageButtonGate({ id: 7 })).toEqual({
      enabled: false,
      hint: IN_PAGE_NOT_WATCH_HINT,
    });
  });

  it('refuses every non-watch page', () => {
    for (const url of [
      'https://example.com/watch?v=aaaaaaaaaaa',
      'https://www.youtube.com/',
      'https://www.youtube.com/shorts/aaaaaaaaaaa',
      'https://www.youtube.com/embed/aaaaaaaaaaa',
    ]) {
      expect(inPageButtonGate({ id: 7, url })).toEqual({
        enabled: false,
        hint: IN_PAGE_NOT_WATCH_HINT,
      });
    }
  });

  it('keeps the checking hint distinct from a failed tab lookup', () => {
    expect(CHECKING_TAB_GATE.enabled).toBe(false);
    expect(CHECKING_TAB_GATE.hint).not.toBe(NO_ACTIVE_TAB_HINT);
  });
});

describe('surface plans', () => {
  it('writes the in-page surface before targeting the checked tab', () => {
    expect(planInPageOpen({ id: 7, url: WATCH })).toEqual({
      ok: true,
      tabId: 7,
      patch: { panelSurface: 'in-page' },
      message: { type: 'OPEN_IN_PAGE_PANEL', tabId: 7 },
    });
  });

  it('refuses an in-page open without a watch tab', () => {
    expect(planInPageOpen(null)).toEqual({
      ok: false,
      error: NO_ACTIVE_TAB_HINT,
    });
    expect(
      planInPageOpen({ id: 7, url: 'https://www.youtube.com/' }),
    ).toEqual({ ok: false, error: IN_PAGE_NOT_WATCH_HINT });
  });

  it('writes side and asks the checked watch tab to close', () => {
    expect(planSidePanelOpen({ id: 7, url: WATCH })).toEqual({
      patch: { panelSurface: 'side' },
      close: { type: 'CLOSE_IN_PAGE_PANEL', tabId: 7 },
    });
  });

  it('lets the background resolve a close when the tab is not a watch page', () => {
    expect(planSidePanelOpen({ id: 7, url: 'https://example.com/' })).toEqual({
      patch: { panelSurface: 'side' },
      close: { type: 'CLOSE_IN_PAGE_PANEL' },
    });
    expect(planSidePanelOpen(null).close).toEqual({
      type: 'CLOSE_IN_PAGE_PANEL',
    });
  });
});

describe('in-page open result', () => {
  it('confirms only an explicit ok response', () => {
    expect(inPageOpenConfirmed({ ok: true })).toBe(true);
    expect(inPageOpenConfirmed({ ok: false, error: 'content-unavailable' })).toBe(
      false,
    );
    expect(inPageOpenConfirmed(null)).toBe(false);
    expect(inPageOpenConfirmed({ hello: 'world' })).toBe(false);
  });

  it('maps route and host failures to visible copy', () => {
    expect(inPageOpenErrorCopy({ ok: false, error: 'no-youtube-tab' })).toBe(
      NO_YOUTUBE_TAB_HINT,
    );
    expect(inPageOpenErrorCopy({ ok: false, error: 'not-watch-page' })).toBe(
      IN_PAGE_NOT_WATCH_HINT,
    );
    expect(
      inPageOpenErrorCopy({ ok: false, error: 'content-unavailable' }),
    ).toBe(IN_PAGE_CONTENT_UNAVAILABLE);
    expect(inPageOpenErrorCopy(null)).toBe(IN_PAGE_CONTENT_UNAVAILABLE);
    expect(
      inPageOpenErrorCopy({ ok: false, error: 'settings-unavailable' }),
    ).toBe(SETTINGS_UNAVAILABLE_HINT);
    expect(inPageOpenErrorCopy({ ok: false, error: 'side-surface' })).toBe(
      SURFACE_NOT_SAVED_HINT,
    );
    expect(inPageOpenErrorCopy({ ok: false, error: 'route-failed' })).toBe(
      IN_PAGE_OPEN_FAILED,
    );
    expect(inPageOpenErrorCopy({ hello: 'world' })).toBe(IN_PAGE_OPEN_FAILED);
  });

  it('keeps the side-panel copy explicit', () => {
    expect(SIDE_PANEL_UNSUPPORTED).toContain('116');
    expect(SIDE_PANEL_FAILED).toContain('side panel');
    expect(SURFACE_WRITE_FAILED).toContain('lưu');
  });
});
