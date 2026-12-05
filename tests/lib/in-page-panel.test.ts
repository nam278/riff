import { describe, expect, it } from 'vitest';

import {
  DEFAULT_IN_PAGE_PANEL_WIDTH,
  DEFAULT_PANEL_SURFACE,
  IN_PAGE_PANEL_SETTINGS_REQUEST,
  IN_PAGE_PANEL_WIDTH_MAX,
  IN_PAGE_PANEL_WIDTH_MIN,
  PANEL_SURFACES,
  clampInPagePanelWidth,
  createInPagePanelHostState,
  decideInPagePanelMount,
  isInPagePanelSettings,
  isInPagePanelSettingsMessage,
  isInPagePanelSettingsRequest,
  isInPagePanelSettingsResponse,
  isInPagePanelWidthRequest,
  isPanelSurface,
  panelSurfaceTransition,
  pickInPagePanelSettings,
  reduceInPagePanelHost,
  sameInPagePanelSettings,
} from '@/lib/in-page-panel';

const WATCH = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
const HOME = 'https://www.youtube.com/';

describe('in-page panel defaults and bounds', () => {
  it('keeps old profiles on the Chrome side panel at 360px', () => {
    expect(DEFAULT_PANEL_SURFACE).toBe('side');
    expect(DEFAULT_IN_PAGE_PANEL_WIDTH).toBe(360);
    expect(IN_PAGE_PANEL_WIDTH_MIN).toBe(320);
    expect(IN_PAGE_PANEL_WIDTH_MAX).toBe(560);
    expect(PANEL_SURFACES).toEqual(['side', 'in-page']);
  });

  it('accepts only the two surfaces', () => {
    expect(isPanelSurface('side')).toBe(true);
    expect(isPanelSurface('in-page')).toBe(true);
    expect(isPanelSurface('overlay')).toBe(false);
    expect(isPanelSurface(null)).toBe(false);
    expect(isPanelSurface(undefined)).toBe(false);
  });
});

describe('clampInPagePanelWidth', () => {
  it('clamps both edges', () => {
    expect(clampInPagePanelWidth(0)).toBe(IN_PAGE_PANEL_WIDTH_MIN);
    expect(clampInPagePanelWidth(319)).toBe(IN_PAGE_PANEL_WIDTH_MIN);
    expect(clampInPagePanelWidth(320)).toBe(IN_PAGE_PANEL_WIDTH_MIN);
    expect(clampInPagePanelWidth(420)).toBe(420);
    expect(clampInPagePanelWidth(560)).toBe(IN_PAGE_PANEL_WIDTH_MAX);
    expect(clampInPagePanelWidth(561)).toBe(IN_PAGE_PANEL_WIDTH_MAX);
    expect(clampInPagePanelWidth(10_000)).toBe(IN_PAGE_PANEL_WIDTH_MAX);
  });

  it('rounds pointer widths and falls back for non-finite input', () => {
    expect(clampInPagePanelWidth(400.4)).toBe(400);
    expect(clampInPagePanelWidth(400.5)).toBe(401);
    expect(clampInPagePanelWidth(Number.NaN)).toBe(
      DEFAULT_IN_PAGE_PANEL_WIDTH,
    );
    expect(clampInPagePanelWidth(Number.POSITIVE_INFINITY)).toBe(
      DEFAULT_IN_PAGE_PANEL_WIDTH,
    );
  });
});

describe('settings slice', () => {
  it('defaults missing or invalid settings to side/360', () => {
    expect(pickInPagePanelSettings(null)).toEqual({
      surface: 'side',
      width: DEFAULT_IN_PAGE_PANEL_WIDTH,
    });
    expect(
      pickInPagePanelSettings({
        panelSurface: 'overlay',
        inPagePanelWidth: Number.NaN,
      }),
    ).toEqual({ surface: 'side', width: DEFAULT_IN_PAGE_PANEL_WIDTH });
  });

  it('keeps a stored surface and clamps the width', () => {
    expect(
      pickInPagePanelSettings({
        panelSurface: 'in-page',
        inPagePanelWidth: 480,
      }),
    ).toEqual({ surface: 'in-page', width: 480 });
    expect(
      pickInPagePanelSettings({
        panelSurface: 'in-page',
        inPagePanelWidth: 99,
      }),
    ).toEqual({ surface: 'in-page', width: IN_PAGE_PANEL_WIDTH_MIN });
    expect(
      pickInPagePanelSettings({
        panelSurface: 'in-page',
        inPagePanelWidth: 10_000,
      }),
    ).toEqual({ surface: 'in-page', width: IN_PAGE_PANEL_WIDTH_MAX });
  });

  it('compares settings for the broadcast dedupe', () => {
    expect(
      sameInPagePanelSettings(
        { surface: 'in-page', width: 420 },
        { surface: 'in-page', width: 420 },
      ),
    ).toBe(true);
    expect(
      sameInPagePanelSettings(
        { surface: 'in-page', width: 420 },
        { surface: 'in-page', width: 421 },
      ),
    ).toBe(false);
    expect(
      sameInPagePanelSettings(
        { surface: 'in-page', width: 420 },
        { surface: 'side', width: 420 },
      ),
    ).toBe(false);
  });

  it('validates the settings shape broadcast to the host', () => {
    expect(isInPagePanelSettings({ surface: 'in-page', width: 420 })).toBe(true);
    expect(isInPagePanelSettings({ surface: 'side', width: 320 })).toBe(true);
    expect(isInPagePanelSettings({ surface: 'in-page', width: 319 })).toBe(false);
    expect(isInPagePanelSettings({ surface: 'in-page', width: 420.5 })).toBe(
      false,
    );
    expect(isInPagePanelSettings({ surface: 'overlay', width: 420 })).toBe(
      false,
    );
    expect(isInPagePanelSettings({ surface: 'in-page' })).toBe(false);
  });
});

describe('host messages', () => {
  it('guards the settings request and response', () => {
    expect(IN_PAGE_PANEL_SETTINGS_REQUEST).toEqual({
      type: 'GET_IN_PAGE_PANEL_SETTINGS',
    });
    expect(
      isInPagePanelSettingsRequest({ type: 'GET_IN_PAGE_PANEL_SETTINGS' }),
    ).toBe(true);
    expect(isInPagePanelSettingsRequest({ type: 'GET_VIDEO_STATE' })).toBe(false);
    expect(isInPagePanelSettingsRequest(null)).toBe(false);

    expect(
      isInPagePanelSettingsResponse({
        ok: true,
        settings: { surface: 'in-page', width: 420 },
      }),
    ).toBe(true);
    expect(
      isInPagePanelSettingsResponse({ ok: false, error: 'unavailable' }),
    ).toBe(true);
    expect(
      isInPagePanelSettingsResponse({ ok: true, settings: { width: 420 } }),
    ).toBe(false);
  });

  it('guards the settings broadcast', () => {
    expect(
      isInPagePanelSettingsMessage({
        type: 'IN_PAGE_PANEL_SETTINGS_CHANGED',
        settings: { surface: 'side', width: 360 },
      }),
    ).toBe(true);
    expect(
      isInPagePanelSettingsMessage({
        type: 'PAGE_SUBTITLE_SETTINGS_CHANGED',
        settings: { surface: 'side', width: 360 },
      }),
    ).toBe(false);
    expect(
      isInPagePanelSettingsMessage({
        type: 'IN_PAGE_PANEL_SETTINGS_CHANGED',
        settings: { surface: 'side', width: 999 },
      }),
    ).toBe(false);
  });

  it('guards the debounced width write', () => {
    expect(
      isInPagePanelWidthRequest({ type: 'SET_IN_PAGE_PANEL_WIDTH', width: 420 }),
    ).toBe(true);
    expect(
      isInPagePanelWidthRequest({
        type: 'SET_IN_PAGE_PANEL_WIDTH',
        width: Number.NaN,
      }),
    ).toBe(false);
    expect(
      isInPagePanelWidthRequest({ type: 'SET_IN_PAGE_PANEL_WIDTH', width: '420' }),
    ).toBe(false);
  });
});

describe('mount decision', () => {
  it('mounts only for an explicit in-page open on a watch page', () => {
    expect(
      decideInPagePanelMount({
        explicitOpen: true,
        surface: 'in-page',
        url: WATCH,
      }),
    ).toEqual({ mount: true });
  });

  it('refuses passive loads, the side surface and non-watch pages', () => {
    expect(
      decideInPagePanelMount({
        explicitOpen: false,
        surface: 'in-page',
        url: WATCH,
      }),
    ).toEqual({ mount: false, reason: 'not-requested' });

    expect(
      decideInPagePanelMount({
        explicitOpen: true,
        surface: 'side',
        url: WATCH,
      }),
    ).toEqual({ mount: false, reason: 'side-surface' });

    expect(
      decideInPagePanelMount({
        explicitOpen: true,
        surface: 'in-page',
        url: HOME,
      }),
    ).toEqual({ mount: false, reason: 'not-watch-page' });
  });
});

describe('surface transitions', () => {
  it('writes the surface for every open and keeps it on close', () => {
    expect(panelSurfaceTransition('show-in-page')).toEqual({
      panelSurface: 'in-page',
    });
    expect(panelSurfaceTransition('open-side-panel')).toEqual({
      panelSurface: 'side',
    });
    expect(panelSurfaceTransition('close-in-page')).toEqual({});
  });
});

describe('host lifecycle', () => {
  it('starts closed', () => {
    expect(createInPagePanelHostState()).toEqual({ mounted: false });
  });

  it('mounts on an explicit open for the in-page surface', () => {
    expect(
      reduceInPagePanelHost(createInPagePanelHostState(), {
        type: 'explicit-open',
        surface: 'in-page',
        url: WATCH,
      }),
    ).toEqual({ mounted: true });
  });

  it('does not mount for the side surface or a non-watch open', () => {
    expect(
      reduceInPagePanelHost(createInPagePanelHostState(), {
        type: 'explicit-open',
        surface: 'side',
        url: WATCH,
      }),
    ).toEqual({ mounted: false });

    expect(
      reduceInPagePanelHost(createInPagePanelHostState(), {
        type: 'explicit-open',
        surface: 'in-page',
        url: HOME,
      }),
    ).toEqual({ mounted: false });
  });

  it('close unmounts and keeps the remembered surface for the next open', () => {
    const open = reduceInPagePanelHost(createInPagePanelHostState(), {
      type: 'explicit-open',
      surface: 'in-page',
      url: WATCH,
    });

    expect(reduceInPagePanelHost(open, { type: 'close' })).toEqual({
      mounted: false,
    });
    expect(panelSurfaceTransition('close-in-page')).toEqual({});

    // The stored surface still applies, so another explicit open mounts again.
    const reopened = reduceInPagePanelHost(
      reduceInPagePanelHost(open, { type: 'close' }),
      { type: 'explicit-open', surface: 'in-page', url: WATCH },
    );
    expect(reopened).toEqual({ mounted: true });
  });

  it('unmounts on leaving /watch and does not auto-mount on return', () => {
    const open = reduceInPagePanelHost(createInPagePanelHostState(), {
      type: 'explicit-open',
      surface: 'in-page',
      url: WATCH,
    });

    const left = reduceInPagePanelHost(open, { type: 'navigate', url: HOME });
    expect(left).toEqual({ mounted: false });

    const returned = reduceInPagePanelHost(left, {
      type: 'navigate',
      url: WATCH,
    });
    expect(returned).toEqual({ mounted: false });
  });

  it('stays mounted across watch-to-watch navigation', () => {
    const open = reduceInPagePanelHost(createInPagePanelHostState(), {
      type: 'explicit-open',
      surface: 'in-page',
      url: WATCH,
    });

    expect(
      reduceInPagePanelHost(open, {
        type: 'navigate',
        url: 'https://www.youtube.com/watch?v=bbbbbbbbbbb',
      }),
    ).toEqual({ mounted: true });
  });

  it('unmounts when the stored surface switches to side', () => {
    const open = reduceInPagePanelHost(createInPagePanelHostState(), {
      type: 'explicit-open',
      surface: 'in-page',
      url: WATCH,
    });

    expect(
      reduceInPagePanelHost(open, { type: 'surface-change', surface: 'side' }),
    ).toEqual({ mounted: false });
  });

  it('a surface change to in-page never mounts by itself', () => {
    expect(
      reduceInPagePanelHost(createInPagePanelHostState(), {
        type: 'surface-change',
        surface: 'in-page',
      }),
    ).toEqual({ mounted: false });
  });
});
