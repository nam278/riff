/**
 * In-page mic fallback (v1.24, issue #88).
 *
 * YouTube can block the microphone in the embedded iframe with a
 * Permissions-Policy header even though the iframe carries
 * `allow="microphone"`. No in-iframe retry can fix that, so the drill card
 * switches to the Chrome side panel instead. The click happens inside this
 * extension iframe: `chrome.sidePanel.open()` must run before the surface
 * write, because that write unmounts the iframe.
 *
 * The Chrome side panel is not offered the action; it keeps its current
 * recorder UI.
 */

import { useCallback, useRef } from 'react';
import { toast } from 'sonner';

import { panelSurfaceTransition } from '@/lib/in-page-panel';
import { getRiffStorage } from '@/lib/storage';

import { sendRouteMessage } from '../messaging';
import { planInPageSidePanelHandoff } from '../rules';

const SURFACE_WRITE_FAILED = 'Không lưu được lựa chọn hiển thị. Thử lại.';
const SIDE_PANEL_FAILED = 'Không mở được side panel. Thử lại.';

export type MicPolicyHandoff = {
  /** Null outside the in-page iframe; only that surface offers the action. */
  onRecordInSidePanel: (() => void) | null;
};

export function useMicPolicyHandoff(input: {
  inPageFrame: boolean;
}): MicPolicyHandoff {
  const busyRef = useRef(false);

  const openSidePanel = useCallback(() => {
    if (busyRef.current) {
      return;
    }
    const plan = planInPageSidePanelHandoff({
      inPageFrame: input.inPageFrame,
      sidePanelOpenAvailable: hasSidePanelOpen(),
    });
    if (plan.action === 'not-in-page') {
      return;
    }
    if (plan.action === 'unsupported') {
      toast.error(plan.message);
      return;
    }

    busyRef.current = true;
    // Step 1, inside the click gesture: start opening the Chrome side panel
    // before any await. The open promise never waits on the surface write or
    // the host teardown; waiting for its result before those keeps this iframe
    // alive long enough to report a failure.
    const opening = requestChromeSidePanelOpen();

    void (async () => {
      if (!(await opening)) {
        busyRef.current = false;
        toast.error(SIDE_PANEL_FAILED);
        return;
      }

      try {
        // Step 2: the settings broadcast is what closes the in-page host.
        await getRiffStorage().updateSettings(
          panelSurfaceTransition('open-side-panel'),
        );
      } catch {
        // Leave the iframe mounted: without the surface write the Chrome side
        // panel would open dormant while this one still owns the drill.
        busyRef.current = false;
        toast.error(SURFACE_WRITE_FAILED);
        return;
      }

      // Step 3: the broadcast above already closes the host. The explicit
      // command covers a dropped broadcast and usually lands before teardown.
      void sendRouteMessage({ type: 'CLOSE_IN_PAGE_PANEL' });
    })();
  }, [input.inPageFrame]);

  return {
    onRecordInSidePanel: input.inPageFrame ? openSidePanel : null,
  };
}

function hasSidePanelOpen(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    typeof chrome.sidePanel?.open === 'function'
  );
}

/**
 * Resolve the current window the same callback way the popup does, then call
 * `open()` immediately. `windows.getCurrent` cannot answer synchronously, so
 * the promise only reports whether the open succeeded.
 */
function requestChromeSidePanelOpen(): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    try {
      chrome.windows.getCurrent((currentWindow) => {
        const windowId = currentWindow?.id;
        if (chrome.runtime.lastError || windowId === undefined) {
          resolve(false);
          return;
        }
        try {
          void chrome.sidePanel.open({ windowId }).then(
            () => resolve(true),
            () => resolve(false),
          );
        } catch {
          resolve(false);
        }
      });
    } catch {
      resolve(false);
    }
  });
}
