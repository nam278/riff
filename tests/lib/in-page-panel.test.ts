import { describe, expect, it } from 'vitest';

import {
  DEFAULT_IN_PAGE_PANEL_WIDTH,
  DEFAULT_PANEL_SURFACE,
  IN_PAGE_PANEL_WIDTH_MAX,
  IN_PAGE_PANEL_WIDTH_MIN,
  PANEL_SURFACES,
  clampInPagePanelWidth,
  createInPagePanelHostState,
  decideInPagePanelMount,
  isPanelSurface,
  isYouTubeWatchUrl,
  panelSurfaceTransition,
  reduceInPagePanelHost,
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

describe('watch-page gating', () => {
  it('accepts only /watch on YouTube', () => {
    expect(isYouTubeWatchUrl(WATCH)).toBe(true);
    expect(
      isYouTubeWatchUrl('https://www.youtube.com/watch?app=desktop&v=aaaaaaaaaaa'),
    ).toBe(true);
    expect(isYouTubeWatchUrl('/watch?v=aaaaaaaaaaa')).toBe(true);
    expect(isYouTubeWatchUrl('https://youtube.com/watch?v=aaaaaaaaaaa')).toBe(
      true,
    );
  });

  it('rejects shorts, embeds, the home feed and other hosts', () => {
    expect(isYouTubeWatchUrl('https://www.youtube.com/shorts/aaaaaaaaaaa')).toBe(
      false,
    );
    expect(isYouTubeWatchUrl('https://www.youtube.com/embed/aaaaaaaaaaa')).toBe(
      false,
    );
    expect(isYouTubeWatchUrl(HOME)).toBe(false);
    expect(isYouTubeWatchUrl('https://www.youtube.com/@channel')).toBe(false);
    expect(isYouTubeWatchUrl('https://youtu.be/aaaaaaaaaaa')).toBe(false);
    expect(isYouTubeWatchUrl('https://example.com/watch?v=aaaaaaaaaaa')).toBe(
      false,
    );
    expect(isYouTubeWatchUrl('')).toBe(false);
    expect(isYouTubeWatchUrl('not a url')).toBe(false);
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
