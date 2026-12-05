/**
 * Browser/Chrome helpers for the recorder: permission queries, mic-page tab
 * cleanup, video pause polling and mic-settings deep link.
 */

import { toast } from 'sonner';

import { isRouteError, isVideoState } from '@/app/sidepanel/guards';
import { sendRouteMessage } from '@/app/sidepanel/messaging';
import { useRiffStore } from '@/app/sidepanel/store';
import type { VideoState } from '@/lib/messages';
import {
  PAUSE_POLL_MS,
  PAUSE_WAIT_TIMEOUT_MS,
  micPermissionFromState,
  siteSettingsUrl,
  type MicPermissionState,
} from '@/lib/recorder';

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * v1.24: whether the embedding page delegates `microphone` to this document.
 * `null` when neither the new `permissionsPolicy` nor the legacy
 * `featurePolicy` API exists; the recorder then falls back to the rejection
 * timing signal. Only meaningful in the in-page iframe.
 */
export function microphoneFeatureAllowed(): boolean | null {
  const policyDocument = document as Document & {
    permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
    featurePolicy?: { allowsFeature?: (feature: string) => boolean };
  };
  const policy =
    policyDocument.permissionsPolicy ?? policyDocument.featurePolicy;
  if (typeof policy?.allowsFeature !== 'function') {
    return null;
  }
  try {
    return policy.allowsFeature('microphone');
  } catch {
    return null;
  }
}

export async function queryMicPermission(): Promise<MicPermissionState> {
  if (!navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    });
    return micPermissionFromState(status.state);
  } catch {
    return 'unknown';
  }
}

export function chromeApi(): typeof chrome | null {
  return typeof chrome === 'undefined' ? null : chrome;
}

export function closeMicPage(tabIdRef: { current: number | null }): void {
  const id = tabIdRef.current;
  tabIdRef.current = null;
  if (id === null) {
    return;
  }
  try {
    void chromeApi()?.tabs?.remove(id).catch(() => undefined);
  } catch {
    // The learner may have closed the tab already.
  }
}

export async function waitForVideoPaused(): Promise<boolean> {
  const deadline = Date.now() + PAUSE_WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const tabId = useRiffStore.getState().tabId;
    const response = await sendRouteMessage({
      type: 'GET_VIDEO_STATE',
      tabId: tabId ?? undefined,
    });
    if (isRouteError(response)) {
      return false;
    }
    if (isVideoState(response)) {
      const video: VideoState = response;
      if (!video.hasVideo) {
        return false;
      }
      if (video.isAd || video.isLive) {
        return false;
      }
      if (video.paused) {
        return true;
      }
    }
    await sleep(PAUSE_POLL_MS);
  }
  return false;
}

/**
 * Wait until the YouTube tab owns the window again after the permission tab
 * closes. First grants used to record while the permission page was still in
 * front, so the learner missed the start of the take. The wait is short and
 * best-effort; recording proceeds even if the tab never becomes active.
 */
export async function waitForYouTubeTabActive(): Promise<void> {
  const api = chromeApi();
  const target = useRiffStore.getState().tabId;
  if (!api?.tabs?.query || target === null) {
    return;
  }
  const deadline = Date.now() + 800;
  while (Date.now() < deadline) {
    try {
      const tabs = await api.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (tabs.some((tab) => tab.id === target)) {
        return;
      }
    } catch {
      return;
    }
    await sleep(80);
  }
}

export function openMicSettings(): void {
  const api = chromeApi();
  const id = api?.runtime?.id;
  if (!api || !id) {
    toast.error(
      'Không mở được cài đặt micro — mở chrome://settings/content/siteDetails thủ công.',
    );
    return;
  }
  const failed = () => {
    toast.error(
      'Không mở được cài đặt micro — mở chrome://settings/content/siteDetails và chọn Cho phép cho Riff.',
    );
  };
  try {
    api.tabs.create({ url: siteSettingsUrl(id) }).catch(failed);
  } catch {
    // chrome.tabs.create can be unavailable in tests or restricted builds.
    failed();
  }
}
