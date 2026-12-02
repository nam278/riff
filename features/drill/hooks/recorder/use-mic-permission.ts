/**
 * Microphone permission lifecycle: permission-tab creation, grant/denial
 * messages, focus re-query and the settings deep link. The recorder receives
 * only a final result; it never talks to the permission page directly.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { useRiffStore } from '@/app/sidepanel/store';
import {
  MIC_PROMPT_TIMEOUT_MS,
  readMicPermissionMessage,
  type MicErrorKind,
  type MicPermissionState,
} from '@/lib/recorder';

import {
  chromeApi,
  closeMicPage,
  openMicSettings,
  queryMicPermission,
} from './recorder-browser';

type UseMicPermissionOptions = {
  onGranted: () => void;
  onDenied: (reason: MicErrorKind) => void;
  onWaiting: () => void;
};

export type PermissionResult =
  | { kind: 'granted'; pageOpened: boolean }
  | { kind: 'denied' }
  | { kind: 'timeout' }
  | { kind: 'page-denied' }
  | { kind: 'open-failed' };

export function useMicPermission({
  onGranted,
  onDenied,
  onWaiting,
}: UseMicPermissionOptions) {
  const [micPermission, setMicPermission] =
    useState<MicPermissionState>('unknown');
  const grantWaiterRef = useRef<((granted: boolean) => void) | null>(null);
  const pageDenialRef = useRef<MicErrorKind | null>(null);
  const micTabIdRef = useRef<number | null>(null);

  const closePage = useCallback(() => {
    closeMicPage(micTabIdRef);
    useRiffStore.getState().setPermissionPageOpen(false);
  }, []);

  const openMicPage = useCallback(async (): Promise<boolean> => {
    // A page left open by an earlier attempt can still report a denial after
    // this run installs its waiter; close it before opening a new one.
    closePage();
    const api = chromeApi();
    const url = api?.runtime?.getURL?.('mic-permission.html');
    if (!api || !url || !api.tabs?.create) {
      return false;
    }

    // Pin the poll to this YouTube tab *before* the permission tab becomes
    // active: a 1s poll can fire while tabs.create is still resolving, and
    // the active-tab fallback would reset the drill and close this page.
    useRiffStore.getState().setPermissionPageOpen(true);
    try {
      const created = await api.tabs.create({ url, active: true });
      if (typeof created?.id === 'number') {
        micTabIdRef.current = created.id;
        return true;
      }
    } catch {
      // A restricted profile/window can refuse the tab.
    }
    useRiffStore.getState().setPermissionPageOpen(false);
    return false;
  }, [closePage]);

  const waitForGrant = useCallback(async (): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const startedAt = Date.now();
      let poll = 0;
      let timeout = 0;

      const cleanup = () => {
        window.clearInterval(poll);
        window.clearTimeout(timeout);
        if (grantWaiterRef.current === finish) {
          grantWaiterRef.current = null;
        }
      };

      const finish = (granted: boolean) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve(granted);
      };

      grantWaiterRef.current = finish;
      poll = window.setInterval(() => {
        void queryMicPermission().then((permission) => {
          if (permission === 'granted') {
            finish(true);
          } else if (permission === 'denied') {
            finish(false);
          } else if (Date.now() - startedAt >= MIC_PROMPT_TIMEOUT_MS) {
            finish(false);
          }
        });
      }, 1000);
      timeout = window.setTimeout(
        () => finish(false),
        MIC_PROMPT_TIMEOUT_MS + 1000,
      );
    });
  }, []);

  const handleGranted = useCallback(() => {
    setMicPermission('granted');
    onGranted();
    grantWaiterRef.current?.(true);
    // Close the permission tab now instead of leaving it up for a success
    // animation: `start()` waits for the YouTube tab, then records at once.
    if (micTabIdRef.current !== null) {
      closePage();
    }
  }, [closePage, onGranted]);

  // A permission tab can outlive the grant waiter: on timeout/denial the tab
  // is intentionally left open so the learner can still grant and retry.
  // Keep one listener for the hook's lifetime, otherwise closing that tab
  // leaves the poll pinned to the old YouTube tab forever.
  useEffect(() => {
    const tabs = chromeApi()?.tabs;
    if (!tabs?.onRemoved?.addListener) {
      return;
    }

    const onTabRemoved = (removedId: number) => {
      if (removedId !== micTabIdRef.current) {
        return;
      }
      micTabIdRef.current = null;
      useRiffStore.getState().setPermissionPageOpen(false);

      const waiter = grantWaiterRef.current;
      if (!waiter) {
        return;
      }
      // The learner may close the tab right after granting; re-query once.
      window.setTimeout(() => {
        void queryMicPermission().then((permission) => {
          if (grantWaiterRef.current === waiter) {
            waiter(permission === 'granted');
          }
        });
      }, 300);
    };

    tabs.onRemoved.addListener(onTabRemoved);
    return () => {
      try {
        tabs.onRemoved.removeListener(onTabRemoved);
      } catch {
        // No tabs API in this context.
      }
    };
  }, []);

  useEffect(() => {
    const handleMessage = (message: unknown) => {
      const parsed = readMicPermissionMessage(message);
      if (!parsed) {
        return;
      }
      if (parsed.type === 'MIC_PERMISSION_GRANTED') {
        handleGranted();
        return;
      }

      // Only a run that is currently waiting for an answer may turn this into
      // a denial. `openMicPage` closes any page left over from an earlier
      // attempt before a new waiter exists, so a message seen while waiting
      // belongs to the current run; a late one after it settles is ignored.
      if (grantWaiterRef.current === null) {
        return;
      }
      pageDenialRef.current = parsed.reason;
      setMicPermission(parsed.reason === 'denied' ? 'denied' : 'unknown');
      onDenied(parsed.reason);
      grantWaiterRef.current?.(false);
      // Keep the page open: it shows the denial instructions and the settings
      // deep link. The panel closes it once permission is actually granted.
    };

    chromeApi()?.runtime?.onMessage.addListener(handleMessage);
    return () => {
      chromeApi()?.runtime?.onMessage.removeListener(handleMessage);
    };
  }, [handleGranted, onDenied]);

  useEffect(() => {
    let disposed = false;
    const check = () => {
      void queryMicPermission().then((permission) => {
        if (disposed || permission === 'unknown') {
          return;
        }
        setMicPermission(permission);
        if (permission === 'granted') {
          handleGranted();
        }
      });
    };

    check();
    const onFocus = () => check();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        check();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [handleGranted]);

  const requestPermission = useCallback(async (): Promise<PermissionResult> => {
    pageDenialRef.current = null;
    let permission = await queryMicPermission();
    if (permission === 'denied') {
      setMicPermission('denied');
      return { kind: 'denied' };
    }
    if (permission === 'granted') {
      setMicPermission('granted');
      return { kind: 'granted', pageOpened: false };
    }

    setMicPermission(permission);
    onWaiting();
    const pageOpened = await openMicPage();
    if (!pageOpened) {
      return { kind: 'open-failed' };
    }
    const granted = await waitForGrant();
    if (!granted) {
      const pageDenial = pageDenialRef.current;
      pageDenialRef.current = null;
      if (pageDenial) {
        // The mic page already reported the reason and the panel rendered it;
        // leave the page open for its settings deep link.
        return { kind: 'page-denied' };
      }
      // A timeout is not a denial: keep the tab open so the learner can still
      // press Allow after reading, then retry from the panel.
      const finalPermission = await queryMicPermission();
      if (finalPermission === 'denied') {
        setMicPermission('denied');
        return { kind: 'denied' };
      }
      return { kind: 'timeout' };
    }

    setMicPermission('granted');
    closePage();
    return { kind: 'granted', pageOpened: true };
  }, [closePage, onWaiting, openMicPage, waitForGrant]);

  const cancelWait = useCallback(() => {
    grantWaiterRef.current?.(false);
    grantWaiterRef.current = null;
  }, []);

  const setPermission = useCallback((state: MicPermissionState) => {
    setMicPermission(state);
  }, []);

  return {
    micPermission,
    requestPermission,
    closePage,
    cancelWait,
    setPermission,
    openSettings: openMicSettings,
  };
}

export type MicPermission = ReturnType<typeof useMicPermission>;
