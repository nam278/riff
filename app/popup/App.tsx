import { PanelRight, PanelTopOpen } from 'lucide-react';

import { Toaster } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { SettingsContent } from '@/features/settings/components/SettingsContent';

import { usePopupController } from './use-popup-controller';

export default function App() {
  const popup = usePopupController();
  const { sections, tabs } = popup;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <header className="shrink-0 border-b-2 border-foreground px-3 py-2.5">
        <div className="min-w-0">
          <h1 className="comic-title text-2xl leading-none">RIFF!</h1>
          <p className="mt-0.5 text-[10px] font-bold text-muted-foreground">
            Cài đặt nhanh — lưu ngay trên máy.
          </p>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            onClick={popup.openSidePanel}
            size="sm"
            type="button"
            variant="outline"
          >
            <PanelRight aria-hidden="true" />
            Mở side panel
          </Button>
          <Button
            disabled={!popup.inPageGate.enabled}
            onClick={popup.openInPage}
            size="sm"
            type="button"
          >
            <PanelTopOpen aria-hidden="true" />
            Hiện trên trang
          </Button>
        </div>

        {popup.inPageGate.hint !== null ? (
          <p className="mt-1.5 text-[10px] leading-snug font-bold text-muted-foreground">
            {popup.inPageGate.hint}
          </p>
        ) : null}

        {popup.surfaceError !== null ? (
          <p
            className="mt-2 rounded-md border-2 border-foreground/30 bg-destructive/15 px-2 py-1 text-[10px] leading-snug font-bold text-destructive"
            role="alert"
          >
            {popup.surfaceError}
          </p>
        ) : null}
      </header>

      <main className="flex min-h-0 flex-1 flex-col px-3 py-2.5">
        <SettingsContent
          {...sections}
          onSelectTab={tabs.selectTab}
          tab={tabs.tab}
          visitedTabs={tabs.visitedTabs}
        />
      </main>
      <Toaster position="top-center" />
    </div>
  );
}
