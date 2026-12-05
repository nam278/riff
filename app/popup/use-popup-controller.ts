import { useCallback, useEffect, useState } from 'react';

import { sendRouteMessage } from '@/app/sidepanel/messaging';
import { useBtwPreference } from '@/features/ai/hooks/useBtwPreference';
import { useLookupPreference } from '@/features/lookup/hooks/useLookupPreference';
import { usePageSubtitlePreference } from '@/features/page-subtitle/hooks/usePageSubtitlePreference';
import { usePageSubtitleStylePreference } from '@/features/page-subtitle/hooks/usePageSubtitleStylePreference';
import { useThemePreference } from '@/features/settings/hooks/useThemePreference';
import { useSettingsTabs } from '@/features/settings/hooks/useSettingsTabs';
import { popupTranslationSettings } from '@/features/settings/popup-settings-view';
import type { SettingsSectionsProps } from '@/features/settings/settings-types';
import { useAutoScrollPreference } from '@/features/transcript/hooks/useAutoScrollPreference';
import { clearPersistentAiTranslationCache } from '@/features/translation/ai-translation-cache';
import { usePopupTranslationReadiness } from '@/features/translation/hooks/usePopupTranslationReadiness';
import { useTranslationPreference } from '@/features/translation/hooks/useTranslationPreference';
import {
  DEFAULT_PANEL_SURFACE,
  type PanelSurface,
} from '@/lib/in-page-panel';
import { getRiffStorage } from '@/lib/storage';

import {
  CHECKING_TAB_GATE,
  SIDE_PANEL_FAILED,
  SIDE_PANEL_UNSUPPORTED,
  SURFACE_WRITE_FAILED,
  inPageButtonGate,
  inPageOpenConfirmed,
  inPageOpenErrorCopy,
  planInPageOpen,
  planSidePanelOpen,
  type PopupActiveTab,
} from './rules';

/**
 * The popup owns no video state: it reads and writes the same global settings
 * as the side panel, so every control here persists immediately. Opening a
 * surface stays a user gesture from this document, and every open writes
 * `panelSurface` before it acts so only one controller runs.
 */
export function usePopupController() {
  const tabs = useSettingsTabs(true);
  const theme = useThemePreference();
  const autoScroll = useAutoScrollPreference();
  const pageSubtitle = usePageSubtitlePreference();
  const pageSubtitleStyle = usePageSubtitleStylePreference(true);
  const translation = useTranslationPreference();
  const translationReadiness = usePopupTranslationReadiness(translation);
  const lookup = useLookupPreference();
  const btw = useBtwPreference();
  const [activeTab, setActiveTab] = useState<PopupActiveTab | null>(null);
  const [tabChecked, setTabChecked] = useState(false);
  const [surfaceError, setSurfaceError] = useState<string | null>(null);

  // `Hiện trên trang` is enabled only for the tab this popup is attached to.
  // The query result stays fixed for the short life of the popup.
  useEffect(() => {
    let cancelled = false;
    const finish = (tab: PopupActiveTab | null) => {
      if (cancelled) {
        return;
      }
      setActiveTab(tab);
      setTabChecked(true);
    };

    try {
      void chrome.tabs
        .query({ active: true, currentWindow: true })
        .then(([tab]) => {
          finish(tab ? { id: tab.id, url: tab.url } : null);
        })
        .catch(() => finish(null));
    } catch {
      finish(null);
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const inPageGate = tabChecked
    ? inPageButtonGate(activeTab)
    : CHECKING_TAB_GATE;

  const openSidePanel = useCallback(() => {
    setSurfaceError(null);
    if (typeof chrome.sidePanel?.open !== 'function') {
      setSurfaceError(SIDE_PANEL_UNSUPPORTED);
      return;
    }

    chrome.windows.getCurrent((currentWindow) => {
      const windowId = currentWindow?.id;
      if (chrome.runtime.lastError || windowId === undefined) {
        setSurfaceError(SIDE_PANEL_FAILED);
        return;
      }

      const plan = planSidePanelOpen(activeTab);
      void (async () => {
        // Open while the click gesture is still live. Writing the surface and
        // closing the host first spends the activation; a failed open would
        // then leave the in-page panel gone with only a generic error.
        try {
          await chrome.sidePanel.open({ windowId });
        } catch {
          setSurfaceError(SIDE_PANEL_FAILED);
          return;
        }

        try {
          await getRiffStorage().updateSettings(plan.patch);
        } catch {
          // The side panel opened but the old surface still owns the drill.
          // Close it again when Chrome 141+ allows and keep the error visible.
          closeChromeSidePanelBestEffort();
          setSurfaceError(SURFACE_WRITE_FAILED);
          return;
        }

        // The broadcast from the write is the other half of the handoff. Await
        // the explicit close so the host is gone before this panel polls.
        await sendRouteMessage(plan.close);
        window.close();
      })();
    });
  }, [activeTab]);

  const openInPage = useCallback(() => {
    setSurfaceError(null);
    const plan = planInPageOpen(activeTab);
    if (!plan.ok) {
      setSurfaceError(plan.error);
      return;
    }

    void (async () => {
      const storage = getRiffStorage();
      let previous: PanelSurface = DEFAULT_PANEL_SURFACE;
      try {
        previous = (await storage.getIndex()).settings.panelSurface;
        await storage.updateSettings(plan.patch);
      } catch {
        setSurfaceError(SURFACE_WRITE_FAILED);
        return;
      }

      // Chrome 141+ can close the side panel; older versions leave it in the
      // dormant handoff. Never pretend it closed.
      closeChromeSidePanelBestEffort();

      const response = await sendRouteMessage(plan.message);
      if (inPageOpenConfirmed(response)) {
        window.close();
        return;
      }

      // A failed open must not leave the Chrome side panel dormant when it was
      // the previous surface. The error below stays visible either way.
      if (previous !== 'in-page') {
        try {
          await storage.updateSettings({ panelSurface: previous });
        } catch {
          // The open failure is the actionable message.
        }
      }
      setSurfaceError(inPageOpenErrorCopy(response));
    })();
  }, [activeTab]);

  const clearAiCache = useCallback(async () => {
    await clearPersistentAiTranslationCache();
  }, []);

  const sections: SettingsSectionsProps = {
    theme: theme.theme,
    resolvedTheme: theme.resolved,
    onThemeChange: theme.setTheme,
    themeStyle: theme.style,
    onThemeStyleChange: theme.setStyle,
    autoScroll: autoScroll.enabled,
    onAutoScrollChange: autoScroll.setEnabled,
    pageSubtitle: pageSubtitle.enabled,
    onPageSubtitleChange: pageSubtitle.setEnabled,
    pageSubtitleInVideo: pageSubtitle.inVideo,
    onPageSubtitleInVideoChange: pageSubtitle.setInVideo,
    pageSubtitleStyle: pageSubtitleStyle.style,
    onPageSubtitleStyleChange: pageSubtitleStyle.setStyle,
    translation: popupTranslationSettings(translation, translationReadiness),
    lookup,
    btw,
    onClearAiCache: clearAiCache,
  };

  return {
    tabs,
    sections,
    inPageGate,
    openSidePanel,
    openInPage,
    surfaceError,
  };
}

/**
 * `chrome.sidePanel.close` shipped in Chrome 141. Feature detection is the
 * whole contract: on older Chrome the function is absent and the side panel
 * stays open in the dormant handoff instead of a fabricated close.
 */
function closeChromeSidePanelBestEffort(): void {
  // The installed types know Chrome 141's close(); older Chrome does not have
  // it at runtime, so the cast only serves the feature detection below.
  const close = (
    chrome.sidePanel as unknown as {
      close?: (options: { windowId: number }) => Promise<void>;
    }
  )?.close;
  if (typeof close !== 'function') {
    return;
  }

  try {
    chrome.windows.getCurrent((currentWindow) => {
      const windowId = currentWindow?.id;
      if (chrome.runtime.lastError || windowId === undefined) {
        return;
      }
      try {
        void close({ windowId }).catch(() => {
          // Already closed, or a tab-specific panel owns this window.
        });
      } catch {
        // Best effort only; the surface setting still prevents two panels.
      }
    });
  } catch {
    // The windows API is unavailable; the surface setting still applies.
  }
}
