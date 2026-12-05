import { TriangleAlert } from 'lucide-react';

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import { LiveManualAbPanel } from './components/live-manual-ab-panel';
import { PanelContent } from './components/panel-content';
import { PanelDialogs } from './components/panel-dialogs';
import { PanelFooter } from './components/panel-footer';
import { PanelHeader } from './components/panel-header';
import type { PanelController } from './use-panel-controller';

type PanelViewProps = {
  panel: PanelController;
};

export function PanelView({ panel }: PanelViewProps) {
  const {
    failureCopy,
    handleNudgePoint,
    handlePlayManual,
    handleSaveMark,
    handleSelectMark,
    handleSetPointA,
    handleSetPointB,
    session,
    view,
  } = panel;

  const manualPanel = (
    <LiveManualAbPanel
      activeMarkId={view.activeMarkId}
      className="border-0 shadow-none"
      disabled={view.isAd}
      draft={view.manualDraft}
      marks={view.progress.loopMarks}
      onDeleteMark={(markId) => {
        void session.deleteMark(markId);
      }}
      onNudge={handleNudgePoint}
      onPlay={handlePlayManual}
      onSave={handleSaveMark}
      onSelectMark={handleSelectMark}
      onSetA={handleSetPointA}
      onSetB={handleSetPointB}
    />
  );

  const failureAlert = failureCopy ? (
    <Alert
      className={cn(
        'comic-panel border-2 border-foreground',
        failureCopy.tone === 'destructive' ? 'bg-destructive/10' : 'bg-secondary/50',
      )}
      variant={failureCopy.tone === 'destructive' ? 'destructive' : 'default'}
    >
      <TriangleAlert aria-hidden="true" />
      <AlertTitle className="text-sm font-black">{failureCopy.title}</AlertTitle>
      <AlertDescription className="text-sm">{failureCopy.description}</AlertDescription>
    </Alert>
  ) : null;

  return (
    <TooltipProvider delay={250}>
      <div
        className="flex h-dvh w-full flex-col overflow-hidden bg-background"
        data-skin-surface=""
      >
        <PanelHeader panel={panel} />
        <PanelContent
          failureAlert={failureAlert}
          manualPanel={manualPanel}
          panel={panel}
        />
        <PanelFooter panel={panel} />
        <PanelDialogs manualPanel={manualPanel} panel={panel} />
        <Toaster position="top-center" />
      </div>
    </TooltipProvider>
  );
}
