/**
 * In-page panel surface rules (v1.24, issue #92).
 *
 * The learner can run the panel in the Chrome side panel or docked inside the
 * YouTube watch page. `Settings.panelSurface` remembers the choice and
 * `Settings.inPagePanelWidth` the docked width; only one surface is active at
 * a time. This module is pure so the popup, side panel and content host share
 * the same decisions without Chrome or React.
 *
 * Mounting is always an explicit act: loading `/watch`, SPA navigation or a
 * settings change never opens the panel on its own. Leaving `/watch` tears the
 * host down, and returning waits for another explicit open.
 */

export const PANEL_SURFACES = ['side', 'in-page'] as const;

export type PanelSurface = (typeof PANEL_SURFACES)[number];

/** Old profiles keep the Chrome side panel. */
export const DEFAULT_PANEL_SURFACE: PanelSurface = 'side';

/** The host clamps pointer resizes to this range before persisting. */
export const IN_PAGE_PANEL_WIDTH_MIN = 320;
export const IN_PAGE_PANEL_WIDTH_MAX = 560;
export const DEFAULT_IN_PAGE_PANEL_WIDTH = 360;

export function isPanelSurface(value: unknown): value is PanelSurface {
  return PANEL_SURFACES.some((surface) => surface === value);
}

/**
 * Pointer resizes arrive fractional; settings require an integer. An aborted
 * drag can produce a non-finite width, so that falls back to the default
 * instead of persisting NaN.
 */
export function clampInPagePanelWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return DEFAULT_IN_PAGE_PANEL_WIDTH;
  }
  return Math.min(
    IN_PAGE_PANEL_WIDTH_MAX,
    Math.max(IN_PAGE_PANEL_WIDTH_MIN, Math.round(width)),
  );
}

const YOUTUBE_WATCH_HOSTS = new Set(['www.youtube.com', 'youtube.com']);

/**
 * The panel is watch-only: Shorts, `/embed`, `/live`, the home feed and every
 * other YouTube page stay out. A relative pathname is accepted because the
 * content script can pass `location.href` and the popup a tab URL into the
 * same check.
 */
export function isYouTubeWatchUrl(url: string): boolean {
  if (url.length === 0) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(url, 'https://www.youtube.com');
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }
  if (!YOUTUBE_WATCH_HOSTS.has(parsed.hostname.toLowerCase())) {
    return false;
  }
  return parsed.pathname === '/watch';
}

export type InPagePanelMountInput = {
  /**
   * True only for the popup's Hiện trên trang (or the mount message it sends).
   * Page loads and SPA navigation never count as an explicit open.
   */
  explicitOpen: boolean;
  surface: PanelSurface;
  url: string;
};

export type InPagePanelMountDecision =
  | { mount: true }
  | {
      mount: false;
      reason: 'not-requested' | 'side-surface' | 'not-watch-page';
    };

/** Order: explicitness, then the remembered surface, then the page. */
export function decideInPagePanelMount(
  input: InPagePanelMountInput,
): InPagePanelMountDecision {
  if (!input.explicitOpen) {
    return { mount: false, reason: 'not-requested' };
  }
  if (input.surface !== 'in-page') {
    return { mount: false, reason: 'side-surface' };
  }
  if (!isYouTubeWatchUrl(input.url)) {
    return { mount: false, reason: 'not-watch-page' };
  }
  return { mount: true };
}

export type PanelSurfaceAction =
  | 'show-in-page'
  | 'open-side-panel'
  | 'close-in-page';

/**
 * The settings patch each entry point writes before it acts (one surface
 * active). Closing omits the field so the remembered surface survives for the
 * next open; width is never touched here.
 */
export type PanelSurfaceTransition = {
  panelSurface?: PanelSurface;
};

export function panelSurfaceTransition(
  action: PanelSurfaceAction,
): PanelSurfaceTransition {
  switch (action) {
    case 'show-in-page':
      return { panelSurface: 'in-page' };
    case 'open-side-panel':
      return { panelSurface: 'side' };
    case 'close-in-page':
      return {};
  }
}

/** Host state for one tab; in-memory only. Surface and width live in settings. */
export type InPagePanelHostState = {
  mounted: boolean;
};

export type InPagePanelHostEvent =
  /** The background routed an explicit mount for this tab. */
  | { type: 'explicit-open'; surface: PanelSurface; url: string }
  /** The host chrome's close button, or a handoff to the Chrome side panel. */
  | { type: 'close' }
  /** SPA location change; ads do not fire this and never unmount. */
  | { type: 'navigate'; url: string }
  /** `panelSurface` changed in settings (popup or side panel). */
  | { type: 'surface-change'; surface: PanelSurface };

export function createInPagePanelHostState(): InPagePanelHostState {
  return { mounted: false };
}

export function reduceInPagePanelHost(
  state: InPagePanelHostState,
  event: InPagePanelHostEvent,
): InPagePanelHostState {
  switch (event.type) {
    case 'explicit-open': {
      const decision = decideInPagePanelMount({
        explicitOpen: true,
        surface: event.surface,
        url: event.url,
      });
      return { mounted: decision.mount };
    }
    case 'close':
      return { mounted: false };
    case 'navigate':
      // Watch-to-watch navigation keeps the host; anything else tears it down.
      // Coming back to `/watch` stays closed until another explicit open.
      return isYouTubeWatchUrl(event.url) ? state : { mounted: false };
    case 'surface-change':
      // A surface change can close the host but never opens it.
      return event.surface === 'in-page' ? state : { mounted: false };
  }
}
