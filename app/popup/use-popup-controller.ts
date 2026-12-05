import { useCallback, useState } from 'react';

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
import { useTranslationPreference } from '@/features/translation/hooks/useTranslationPreference';
import { useSharedTranslationStatus } from '@/features/translation/hooks/useTranslationStatusBridge';

const SIDE_PANEL_UNSUPPORTED =
  'Cần Chrome 116 trở lên để mở side panel từ popup.';
const SIDE_PANEL_FAILED = 'Không mở được side panel. Thử lại.';

/**
 * The popup owns no video state: it reads and writes the same global settings
 * as the side panel, so every control here persists immediately. Opening the
 * side panel stays a user gesture from this document.
 */
export function usePopupController() {
  const tabs = useSettingsTabs(true);
  const theme = useThemePreference();
  const autoScroll = useAutoScrollPreference();
  const pageSubtitle = usePageSubtitlePreference();
  const pageSubtitleStyle = usePageSubtitleStylePreference(true);
  const translation = useTranslationPreference();
  const sharedTranslation = useSharedTranslationStatus();
  const lookup = useLookupPreference();
  const btw = useBtwPreference();
  const [sidePanelError, setSidePanelError] = useState<string | null>(null);

  const openSidePanel = useCallback(() => {
    setSidePanelError(null);
    if (typeof chrome.sidePanel?.open !== 'function') {
      setSidePanelError(SIDE_PANEL_UNSUPPORTED);
      return;
    }

    chrome.windows.getCurrent((currentWindow) => {
      const windowId = currentWindow?.id;
      if (chrome.runtime.lastError || windowId === undefined) {
        setSidePanelError(SIDE_PANEL_FAILED);
        return;
      }
      void chrome.sidePanel
        .open({ windowId })
        .then(() => {
          window.close();
        })
        .catch(() => {
          setSidePanelError(SIDE_PANEL_FAILED);
        });
    });
  }, []);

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
    translation: popupTranslationSettings(translation, sharedTranslation.status, {
      download: sharedTranslation.download,
      retry: sharedTranslation.retry,
    }),
    lookup,
    btw,
    onClearAiCache: clearAiCache,
  };

  return { tabs, sections, openSidePanel, sidePanelError };
}
