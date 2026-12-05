import type { ReactNode } from 'react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { BtwDialog } from '@/features/ai/components/BtwDialog';
import { LookupStack } from '@/features/lookup/components/LookupStack';
import { SettingsDialog } from '@/features/settings/components/SettingsDialog';
import { usePublishTranslationStatus } from '@/features/translation/hooks/useTranslationStatusBridge';

import type { PanelController } from '../use-panel-controller';

type PanelDialogsProps = {
  panel: PanelController;
  manualPanel: ReactNode;
};

export function PanelDialogs({ panel, manualPanel }: PanelDialogsProps) {
  const {
    aiConfig,
    autoScrollPreference,
    btw,
    clearAiCache,
    lookup,
    lookupPreference,
    manualOpen,
    modeCapabilities,
    pageSubtitlePreference,
    pageSubtitleStylePreference,
    resolvedTheme,
    setManualOpen,
    setSettingsOpen,
    setStyle,
    setTheme,
    settingsOpen,
    theme,
    themeStyle,
    translation,
    translationPreference,
  } = panel;

  usePublishTranslationStatus({
    enabled: translationPreference.enabled,
    source: translationPreference.source,
    status: translation.status,
    label: translation.label,
    hint: translation.hint,
    action: translation.action,
    progress: translation.progress,
    download: translation.download,
    retry: translation.retry,
  });

  return (
    <>
      <LookupStack
        cards={lookup.cards}
        onClose={lookup.close}
        onOpen={lookup.open}
        onRetry={lookup.retry}
        onSubmitQuery={lookup.replaceQuery}
      />

      <SettingsDialog
        autoScroll={autoScrollPreference.enabled}
        btw={btw}
        lookup={lookupPreference}
        onAutoScrollChange={autoScrollPreference.setEnabled}
        onClearAiCache={clearAiCache}
        onOpenChange={setSettingsOpen}
        onPageSubtitleChange={pageSubtitlePreference.setEnabled}
        onPageSubtitleInVideoChange={pageSubtitlePreference.setInVideo}
        onPageSubtitleStyleChange={pageSubtitleStylePreference.setStyle}
        onThemeChange={setTheme}
        onThemeStyleChange={setStyle}
        open={settingsOpen}
        pageSubtitle={pageSubtitlePreference.enabled}
        pageSubtitleInVideo={pageSubtitlePreference.inVideo}
        pageSubtitleStyle={pageSubtitleStylePreference.style}
        resolvedTheme={resolvedTheme}
        theme={theme}
        themeStyle={themeStyle}
        translation={{
          action: translation.action,
          download: translation.download,
          enabled: translationPreference.enabled,
          hint: translation.hint,
          label: translation.label,
          preferVietnameseCaptions:
            translationPreference.preferVietnameseCaptions,
          preferAiOverOnDevice:
            translationPreference.preferAiOverOnDevice,
          progress: translation.progress,
          retry: translation.retry,
          setEnabled: translationPreference.setEnabled,
          setPreferVietnameseCaptions:
            translationPreference.setPreferVietnameseCaptions,
          setPreferAiOverOnDevice:
            translationPreference.setPreferAiOverOnDevice,
          setSource: translationPreference.setSource,
          source: translationPreference.source,
          status: translation.status,
        }}
      />

      <BtwDialog
        canRiff={btw.canRiff}
        canVideo={btw.canVideo}
        conversation={btw.conversation}
        onContextChange={btw.setContext}
        onDraftChange={btw.setDraft}
        onNewChat={btw.newChat}
        onOpenChange={btw.setOpen}
        onSend={btw.send}
        onStop={btw.stop}
        open={btw.open}
        providerLabel={aiConfig.providerLabel}
      />

      {modeCapabilities.drill ? (
        <Dialog onOpenChange={setManualOpen} open={manualOpen}>
          <DialogContent className="max-h-[85dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="comic-title text-2xl">Đặt A/B thủ công</DialogTitle>
              <DialogDescription className="text-sm">
                Tua video trên YouTube tới chỗ muốn luyện, rồi đặt A và B. Panel chỉ đọc
                thời điểm hiện tại của video, không tự tua.
              </DialogDescription>
            </DialogHeader>
            {manualPanel}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
