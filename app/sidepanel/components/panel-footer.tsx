import { DrillControls } from '@/features/drill/components/DrillControls';

import type { PanelController } from '../use-panel-controller';

type PanelFooterProps = {
  panel: PanelController;
};

export function PanelFooter({ panel }: PanelFooterProps) {
  const {
    aba,
    canRecord,
    controlsDisabled,
    disabledReason,
    drill,
    handleOpenManual,
    handlePlay,
    handleRate,
    handleRecord,
    manualDisabled,
    modeCapabilities,
    range,
    rangeLabel,
    ratingDisabled,
    recordHint,
    recorder,
    session,
    view,
  } = panel;

  // Dictation owns its own card; no transport, recorder or rating footer.
  if (modeCapabilities.dictation) {
    return null;
  }

  if (!modeCapabilities.drill) {
    return (
      <div className="shrink-0 border-t-2 border-foreground bg-card px-3 py-2">
        <p className="text-[11px] leading-snug font-bold text-muted-foreground">
          {view.paused
            ? 'Video đang tạm dừng — bấm Play trên YouTube, hoặc bấm một câu để tua và phát.'
            : 'Đang phát liên tục như YouTube — bấm một câu để tua tới đó.'}
        </p>
      </div>
    );
  }

  return (
    <DrillControls
      canCompare={
        recorder.takes.length > 0 &&
        range !== null &&
        !controlsDisabled &&
        !recorder.active
      }
      canRecord={canRecord}
      compareRunning={aba.running}
      disabled={controlsDisabled}
      disabledReason={disabledReason}
      drillPhase={drill.state.phase}
      manualActive={view.rangeSource === 'manual'}
      manualDisabled={manualDisabled || recorder.active}
      micBlocked={recorder.micBlocked}
      onCompare={() => {
        if (recorder.active || aba.running) {
          return;
        }
        void aba.playSequence();
      }}
      onOpenManual={handleOpenManual}
      onOpenMicSettings={recorder.openSettings}
      onPlay={handlePlay}
      onRate={handleRate}
      onRateChange={session.setRate}
      onRateCommit={session.commitRate}
      onRecord={handleRecord}
      onStop={() => {
        aba.cancel();
        void session.stopRiff();
      }}
      onStopRecord={recorder.stop}
      phase={view.loopPhase}
      range={range}
      rangeLabel={rangeLabel}
      rate={view.rate}
      ratingDisabled={ratingDisabled}
      ratingValue={drill.state.rating}
      recordHint={recordHint}
      recorderStage={recorder.stage}
    />
  );
}
