/**
 * Side-panel → background transport (design spec §4, §5).
 *
 * The side panel never calls `chrome.tabs.sendMessage`; the background router
 * resolves the active YouTube tab and answers with a `RouteResponse`. A missing
 * runtime or a rejected send resolves to `null`, which callers render as a
 * connection error instead of throwing into React.
 */

import type { Msg, RouteResponse } from '../../lib/messages';
import { isRouteResponse } from './guards';

type RuntimeLike = {
  sendMessage?: (message: unknown) => Promise<unknown>;
};

function runtime(): RuntimeLike | null {
  const chromeApi = (
    globalThis as { chrome?: { runtime?: RuntimeLike } }
  ).chrome;
  return chromeApi?.runtime?.sendMessage ? chromeApi.runtime : null;
}

export async function sendRouteMessage(message: Msg): Promise<RouteResponse | null> {
  const api = runtime();
  if (!api?.sendMessage) {
    return null;
  }

  try {
    const response = await api.sendMessage(message);
    return isRouteResponse(response) ? response : null;
  } catch {
    return null;
  }
}
