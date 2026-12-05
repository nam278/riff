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
