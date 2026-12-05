/**
 * Which app the side-panel document should render (v1.24, issue #89).
 *
 * `sidepanel.html` has two lives: the Chrome side panel and the iframe the
 * in-page host mounts with `?surface=in-page`. Only one may run the panel
 * controller. The Chrome side panel goes dormant while the stored surface is
 * `in-page`; the host owns the iframe, including its teardown when the learner
 * switches back to `side` (where it shows no drill while it unmounts).
 * Pure; no Chrome or React.
 */

import {
  isPanelSurface,
  type PanelSurface,
} from '@/lib/in-page-panel';

export type PanelAppMode = 'loading' | 'dormant' | 'active';

/**
 * v1.24 issue #88: the in-page mic fallback. YouTube's Permissions-Policy can
 * block the mic in the embedded iframe, so the only working path is the Chrome
 * side panel. The order matters: `open()` runs inside the click gesture before
 * the surface write, because that write unmounts the iframe.
 */
export const IN_PAGE_HANDOFF_STEPS = [
  'open-chrome-side-panel',
  'write-side-surface',
  'close-in-page-host',
] as const;

export type InPageHandoffStep = (typeof IN_PAGE_HANDOFF_STEPS)[number];

export type InPageSidePanelHandoffPlan =
  | { action: 'open'; steps: typeof IN_PAGE_HANDOFF_STEPS }
  | { action: 'unsupported'; message: string }
  | { action: 'not-in-page' };

export const IN_PAGE_SIDE_PANEL_UNSUPPORTED =
  'Cần Chrome 116 trở lên để mở side panel.';

export function planInPageSidePanelHandoff(input: {
  /** True only for the host's `sidepanel.html?surface=in-page` iframe. */
  inPageFrame: boolean;
  /** `typeof chrome.sidePanel?.open === 'function'` (Chrome 116+). */
  sidePanelOpenAvailable: boolean;
}): InPageSidePanelHandoffPlan {
  if (!input.inPageFrame) {
    return { action: 'not-in-page' };
  }
  if (!input.sidePanelOpenAvailable) {
    return { action: 'unsupported', message: IN_PAGE_SIDE_PANEL_UNSUPPORTED };
  }
  return { action: 'open', steps: IN_PAGE_HANDOFF_STEPS };
}

export function isInPagePanelFrame(search: string): boolean {
  try {
    return new URLSearchParams(search).get('surface') === 'in-page';
  } catch {
    return false;
  }
}

/**
 * Read `settings.panelSurface` from a raw `index` storage value. A storage
 * change can carry an older/malformed payload, so an invalid field is treated
 * as "no update" instead of flipping the surface.
 */
export function panelSurfaceFromIndex(
  value: unknown,
): PanelSurface | null {
  if (!isRecord(value)) {
    return null;
  }
  const settings = value.settings;
  if (!isRecord(settings)) {
    return null;
  }
  return isPanelSurface(settings.panelSurface)
    ? settings.panelSurface
    : null;
}

export function decidePanelAppMode(input: {
  /** `null` until the index read resolves. */
  surface: PanelSurface | null;
  /** True only for the host's `sidepanel.html?surface=in-page` iframe. */
  inPageFrame: boolean;
}): PanelAppMode {
  if (input.inPageFrame) {
    // The host creates this iframe only for an in-page open and unmounts it
    // when the surface changes. `side` means that teardown is under way, so
    // stop the controller now rather than waiting for the iframe removal.
    return input.surface === 'side' ? 'loading' : 'active';
  }
  if (input.surface === null) {
    return 'loading';
  }
  return input.surface === 'in-page' ? 'dormant' : 'active';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
