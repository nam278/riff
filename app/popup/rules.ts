/**
 * Popup surface rules (v1.24, issue #89).
 *
 * The popup is chrome, not Settings: it chooses which surface runs the same
 * side-panel app. Every open writes `panelSurface` before it sends a command,
 * so the in-page host and the Chrome side panel never both run the controller.
 * Pure; no Chrome or React, so Vitest covers every gate and message decision.
 */

import {
  panelSurfaceTransition,
  type PanelSurfaceTransition,
} from '@/lib/in-page-panel';
import type { Msg } from '@/lib/messages';
import { isYouTubeWatchUrl } from '@/lib/youtube';

/** The slice of the active tab the surface buttons need. */
export type PopupActiveTab = { id?: number; url?: string };

export type InPageGate = {
  enabled: boolean;
  hint: string | null;
};

export const CHECKING_TAB_GATE: InPageGate = {
  enabled: false,
  hint: 'Đang kiểm tra tab đang mở…',
};

export const NO_ACTIVE_TAB_HINT = 'Không tìm thấy tab đang mở.';
export const IN_PAGE_NOT_WATCH_HINT =
  'Hiện trên trang chỉ dùng được khi tab đang mở là một video YouTube (/watch).';
export const NO_YOUTUBE_TAB_HINT =
  'Tab đang mở không phải YouTube. Mở một video YouTube để dùng panel trong trang.';
export const IN_PAGE_CONTENT_UNAVAILABLE =
  'Không kết nối được với trang YouTube. Tải lại tab rồi thử lại.';
export const SETTINGS_UNAVAILABLE_HINT =
  'Không đọc được cài đặt panel trên trang. Thử lại.';
export const SURFACE_NOT_SAVED_HINT =
  'Lựa chọn hiển thị chưa được lưu. Thử lại.';
export const IN_PAGE_OPEN_FAILED = 'Không mở được panel trên trang. Thử lại.';
export const SURFACE_WRITE_FAILED =
  'Không lưu được lựa chọn hiển thị. Thử lại.';
export const SIDE_PANEL_UNSUPPORTED =
  'Cần Chrome 116 trở lên để mở side panel từ popup.';
export const SIDE_PANEL_FAILED = 'Không mở được side panel. Thử lại.';

/**
 * `Hiện trên trang` is only usable on a YouTube `/watch` tab. A non-YouTube
 * tab usually hides its URL without the `tabs` permission, which lands on the
 * same hint: the learner needs a watch tab before either case works.
 */
export function inPageButtonGate(tab: PopupActiveTab | null): InPageGate {
  if (tab === null || typeof tab.id !== 'number') {
    return { enabled: false, hint: NO_ACTIVE_TAB_HINT };
  }
  if (typeof tab.url !== 'string' || !isYouTubeWatchUrl(tab.url)) {
    return { enabled: false, hint: IN_PAGE_NOT_WATCH_HINT };
  }
  return { enabled: true, hint: null };
}

export type InPageOpenPlan =
  | {
      ok: true;
      tabId: number;
      /** Persist before routing: the host re-reads it on the open command. */
      patch: PanelSurfaceTransition;
      message: Extract<Msg, { type: 'OPEN_IN_PAGE_PANEL' }>;
    }
  | { ok: false; error: string };

export function planInPageOpen(tab: PopupActiveTab | null): InPageOpenPlan {
  const gate = inPageButtonGate(tab);
  if (!gate.enabled || tab === null || typeof tab.id !== 'number') {
    return { ok: false, error: gate.hint ?? NO_ACTIVE_TAB_HINT };
  }
  return {
    ok: true,
    tabId: tab.id,
    patch: panelSurfaceTransition('show-in-page'),
    message: { type: 'OPEN_IN_PAGE_PANEL', tabId: tab.id },
  };
}

export type SidePanelOpenPlan = {
  patch: PanelSurfaceTransition;
  /**
   * Best effort: the settings broadcast already closes a mounted host. Target
   * the checked watch tab when there is one, otherwise let the background
   * resolve the active tab (and report no-youtube-tab when there is none).
   */
  close: Extract<Msg, { type: 'CLOSE_IN_PAGE_PANEL' }>;
};

export function planSidePanelOpen(
  tab: PopupActiveTab | null,
): SidePanelOpenPlan {
  const tabId =
    tab !== null &&
    typeof tab.id === 'number' &&
    typeof tab.url === 'string' &&
    isYouTubeWatchUrl(tab.url)
      ? tab.id
      : undefined;

  return {
    patch: panelSurfaceTransition('open-side-panel'),
    close:
      tabId === undefined
        ? { type: 'CLOSE_IN_PAGE_PANEL' }
        : { type: 'CLOSE_IN_PAGE_PANEL', tabId },
  };
}

/** A malformed or missing reply is never a success: stay open with a message. */
export function inPageOpenConfirmed(response: unknown): boolean {
  return isRecord(response) && response.ok === true;
}

export function inPageOpenErrorCopy(response: unknown): string {
  if (response === null || response === undefined) {
    return IN_PAGE_CONTENT_UNAVAILABLE;
  }

  const error =
    isRecord(response) && typeof response.error === 'string'
      ? response.error
      : null;

  switch (error) {
    case 'no-youtube-tab':
      return NO_YOUTUBE_TAB_HINT;
    case 'not-watch-page':
      return IN_PAGE_NOT_WATCH_HINT;
    case 'content-unavailable':
      return IN_PAGE_CONTENT_UNAVAILABLE;
    case 'settings-unavailable':
      return SETTINGS_UNAVAILABLE_HINT;
    case 'side-surface':
      return SURFACE_NOT_SAVED_HINT;
    case 'route-failed':
    case 'invalid-message':
    default:
      return IN_PAGE_OPEN_FAILED;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
