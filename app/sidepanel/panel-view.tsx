import { TriangleAlert } from 'lucide-react';

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ManualAbPanel } from '@/features/drill/components/ManualAbPanel';
import { TakeReview } from '@/features/drill/components/TakeReview';
import { cn } from '@/lib/utils';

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
    aba,
    cue,
    drill,
    failureCopy,
    handleNudgePoint,
    handlePlayManual,
    handleSaveMark,
    handleSelectMark,
    handleSetPointA,
    handleSetPointB,
    nextRiffId,
    recorder,
    riffDurationMs,
    session,
    view,
  } = panel;

  const takeReview = (
    <TakeReview
      abaError={aba.error}
      abaRunning={aba.running}
      abaStage={aba.stage}
      activeTakeId={recorder.activeTake?.id ?? null}
      audioWarning={recorder.audioWarning}
      cue={cue}
      drillPhase={drill.state.phase}
      nextAvailable={nextRiffId !== null}
      onNext={panel.handleNext}
      onOpenMicSettings={recorder.openSettings}
      onPlayAba={() => {
        void aba.play();
      }}
      onRetry={panel.handleRetry}
      onStopRecord={recorder.stop}
      onTake2={panel.handleTake2}
      rating={drill.state.rating}
      recorder={{
        stage: recorder.stage,
        elapsedMs: recorder.elapsedMs,
        autoStopMs: recorder.autoStopMs,
        error: recorder.error,
        micBlocked: recorder.micBlocked,
      }}
      reviewed={drill.state.reviewed}
      riffDurationMs={riffDurationMs > 0 ? riffDurationMs : null}
      takeNumber={drill.state.take}
      takes={recorder.takes}
    />
  );

  const manualPanel = (
    <ManualAbPanel
      activeMarkId={view.activeMarkId}
      className="border-0 shadow-none"
      currentTimeMs={view.currentTimeMs}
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
      <div className="flex h-dvh w-full flex-col overflow-hidden bg-background">
        <PanelHeader panel={panel} />
        <PanelContent
          failureAlert={failureAlert}
          manualPanel={manualPanel}
          panel={panel}
          takeReview={takeReview}
        />
        <PanelFooter panel={panel} />
        <PanelDialogs manualPanel={manualPanel} panel={panel} />
        <Toaster position="top-center" />
      </div>
    </TooltipProvider>
  );
}
