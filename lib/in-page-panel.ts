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

import { isYouTubeWatchUrl } from './youtube';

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

/** The only settings the host needs; both live in the shared index. */
export type InPagePanelSettings = {
  surface: PanelSurface;
  width: number;
};

/**
 * Pick a usable slice from a raw index. Old profiles may miss both fields and
 * a hand-edited index may carry junk, so the host falls back instead of
 * mounting at an unusable size.
 */
export function pickInPagePanelSettings(
  settings:
    | { panelSurface?: unknown; inPagePanelWidth?: unknown }
    | null
    | undefined,
): InPagePanelSettings {
  const surface = settings?.panelSurface;
  const width = settings?.inPagePanelWidth;
  return {
    surface: isPanelSurface(surface) ? surface : DEFAULT_PANEL_SURFACE,
    width:
      typeof width === 'number'
        ? clampInPagePanelWidth(width)
        : DEFAULT_IN_PAGE_PANEL_WIDTH,
  };
}

export function sameInPagePanelSettings(
  left: InPagePanelSettings,
  right: InPagePanelSettings,
): boolean {
  return left.surface === right.surface && left.width === right.width;
}

export function isInPagePanelSettings(
  value: unknown,
): value is InPagePanelSettings {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isPanelSurface(value.surface) &&
    typeof value.width === 'number' &&
    Number.isInteger(value.width) &&
    value.width >= IN_PAGE_PANEL_WIDTH_MIN &&
    value.width <= IN_PAGE_PANEL_WIDTH_MAX
  );
}

/**
 * The host content script cannot read the trusted storage area, so it asks the
 * background for this slice when an explicit open arrives and then follows the
 * broadcast below. `chrome.storage.onChanged` in the worker drives it.
 */
export type InPagePanelSettingsRequest = {
  type: 'GET_IN_PAGE_PANEL_SETTINGS';
};

export const IN_PAGE_PANEL_SETTINGS_REQUEST: InPagePanelSettingsRequest = {
  type: 'GET_IN_PAGE_PANEL_SETTINGS',
};

/** Background broadcast after any index change; a surface can close, never open. */
export type InPagePanelSettingsMessage = {
  type: 'IN_PAGE_PANEL_SETTINGS_CHANGED';
  settings: InPagePanelSettings;
};

export type InPagePanelSettingsResponse =
  | { ok: true; settings: InPagePanelSettings }
  | { ok: false; error: 'unavailable' };

/** The host clamps first; background clamps again before persisting. */
export type InPagePanelWidthRequest = {
  type: 'SET_IN_PAGE_PANEL_WIDTH';
  width: number;
};

export function isInPagePanelSettingsRequest(
  value: unknown,
): value is InPagePanelSettingsRequest {
  return isRecord(value) && value.type === 'GET_IN_PAGE_PANEL_SETTINGS';
}

export function isInPagePanelSettingsMessage(
  value: unknown,
): value is InPagePanelSettingsMessage {
  return (
    isRecord(value) &&
    value.type === 'IN_PAGE_PANEL_SETTINGS_CHANGED' &&
    isInPagePanelSettings(value.settings)
  );
}

export function isInPagePanelSettingsResponse(
  value: unknown,
): value is InPagePanelSettingsResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return isInPagePanelSettings(value.settings);
  }
  return value.ok === false && value.error === 'unavailable';
}

export function isInPagePanelWidthRequest(
  value: unknown,
): value is InPagePanelWidthRequest {
  return (
    isRecord(value) &&
    value.type === 'SET_IN_PAGE_PANEL_WIDTH' &&
    typeof value.width === 'number' &&
    Number.isFinite(value.width)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
