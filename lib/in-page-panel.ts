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

import type { ThemeMode, ThemeStyle } from './storage';
import {
  isThemeMode,
  isThemeStyle,
  resolveTheme,
  type ResolvedTheme,
} from './theme';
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

type HostPalette = {
  background: string;
  foreground: string;
  accent: string;
};

/**
 * The host chrome sits outside the iframe, so it cannot inherit the app's CSS
 * variables. Mirror each skin's background/foreground/primary tokens here so
 * the top bar and resize gutter follow the same light/dark mode and skin.
 */
const HOST_PALETTE: Record<
  ThemeStyle,
  Record<ResolvedTheme, HostPalette>
> = {
  comic: {
    light: {
      background: 'oklch(0.982 0.017 92)',
      foreground: 'oklch(0.17 0.01 260)',
      accent: 'oklch(0.58 0.235 26)',
    },
    dark: {
      background: 'oklch(0.16 0.01 260)',
      foreground: 'oklch(0.97 0.01 92)',
      accent: 'oklch(0.68 0.2 26)',
    },
  },
  studio: {
    light: {
      background: 'oklch(0.954 0.013 82.4)',
      foreground: 'oklch(0.232 0.006 78.2)',
      accent: 'oklch(0.59 0.188 31.6)',
    },
    dark: {
      background: 'oklch(0.196 0 89.9)',
      foreground: 'oklch(0.954 0.013 82.4)',
      accent: 'oklch(0.645 0.184 31.8)',
    },
  },
  notebook: {
    light: {
      background: 'oklch(0.973 0.018 89.4)',
      foreground: 'oklch(0.289 0 89.9)',
      accent: 'oklch(0.417 0.093 258.5)',
    },
    dark: {
      background: 'oklch(0.253 0.011 156.3)',
      foreground: 'oklch(0.937 0.014 93)',
      accent: 'oklch(0.754 0.068 250.1)',
    },
  },
  editorial: {
    light: {
      background: 'oklch(0.985 0.003 106.4)',
      foreground: 'oklch(0.191 0 89.9)',
      accent: 'oklch(0.501 0.178 28.7)',
    },
    dark: {
      background: 'oklch(0.182 0 89.9)',
      foreground: 'oklch(0.955 0.008 91.5)',
      accent: 'oklch(0.639 0.17 27.5)',
    },
  },
  cassette: {
    light: {
      background: 'oklch(0.92 0.042 83.9)',
      foreground: 'oklch(0.313 0.019 39.3)',
      accent: 'oklch(0.624 0.142 50.4)',
    },
    dark: {
      background: 'oklch(0.257 0.017 50.7)',
      foreground: 'oklch(0.92 0.042 83.9)',
      accent: 'oklch(0.712 0.131 54.6)',
    },
  },
};

export type InPagePanelHostTheme = HostPalette & {
  mode: ResolvedTheme;
  style: ThemeStyle;
  shadow: string;
};

/** Resolve the extension theme for the host chrome around the iframe. */
export function resolveInPagePanelHostTheme(
  theme: ThemeMode,
  style: ThemeStyle,
  prefersDark: boolean,
): InPagePanelHostTheme {
  const mode = resolveTheme(theme, prefersDark);
  return {
    mode,
    style,
    ...HOST_PALETTE[style][mode],
    shadow:
      mode === 'dark' ? 'oklch(0 0 0 / 0.55)' : 'oklch(0 0 0 / 0.16)',
  };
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

/** The settings the host needs; all live in the shared index. */
export type InPagePanelSettings = {
  surface: PanelSurface;
  width: number;
  theme: ThemeMode;
  themeStyle: ThemeStyle;
};

/**
 * Pick a usable slice from a raw index. Old profiles may miss fields and a
 * hand-edited index may carry junk, so the host falls back instead of mounting
 * at an unusable size or an unstyled chrome.
 */
export function pickInPagePanelSettings(
  settings:
    | {
        panelSurface?: unknown;
        inPagePanelWidth?: unknown;
        theme?: unknown;
        themeStyle?: unknown;
      }
    | null
    | undefined,
): InPagePanelSettings {
  const surface = settings?.panelSurface;
  const width = settings?.inPagePanelWidth;
  const theme = settings?.theme;
  const themeStyle = settings?.themeStyle;
  return {
    surface: isPanelSurface(surface) ? surface : DEFAULT_PANEL_SURFACE,
    width:
      typeof width === 'number'
        ? clampInPagePanelWidth(width)
        : DEFAULT_IN_PAGE_PANEL_WIDTH,
    theme: isThemeMode(theme) ? theme : 'system',
    themeStyle: isThemeStyle(themeStyle) ? themeStyle : 'comic',
  };
}

export function sameInPagePanelSettings(
  left: InPagePanelSettings,
  right: InPagePanelSettings,
): boolean {
  return (
    left.surface === right.surface &&
    left.width === right.width &&
    left.theme === right.theme &&
    left.themeStyle === right.themeStyle
  );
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
    value.width <= IN_PAGE_PANEL_WIDTH_MAX &&
    isThemeMode(value.theme) &&
    isThemeStyle(value.themeStyle)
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
