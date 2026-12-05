import { GuidedDrillCard } from '@/features/drill/components/GuidedDrillCard';
import { DictationCard } from '@/features/dictation/components/DictationCard';

import type { PanelController } from '../use-panel-controller';

type PanelFooterProps = {
  panel: PanelController;
};

export function PanelFooter({ panel }: PanelFooterProps) {
  const {
    aba,
    activeSegment,
    activeTake,
    canRecord,
    controlsDisabled,
    dictation,
    disabledReason,
    drill,
    handleNext,
    handleOpenManual,
    handlePlay,
    handlePlayTake,
    handleRate,
    handleRecord,
    handleRetry,
    handleSelectTake,
    handleTake2,
    manualDisabled,
    modeCapabilities,
    nextRiffId,
    onRecordInSidePanel,
    range,
    ratingDisabled,
    recorder,
    session,
    translation,
    view,
  } = panel;

  // Nghe chép pins its input card at the bottom so the queue can scroll and
  // auto-centre the current sentence without dragging the card away.
  if (modeCapabilities.dictation) {
    const currentSegment = dictation.currentSegment;
    if (!currentSegment) {
      return null;
    }
    const translating =
      translation.status === 'checking' ||
      translation.status === 'downloading';
    return (
      <section
        aria-label="Nghe chép câu này"
        className="shrink-0 border-t-2 border-foreground bg-card/95 px-3 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))]"
      >
        <div className="max-h-[60vh] overflow-y-auto overscroll-contain px-1 pb-1">
          <DictationCard
            canNext={dictation.canNext}
            canPrevious={dictation.canPrevious}
            currentIndex={dictation.currentIndex}
            disabled={controlsDisabled}
            draft={dictation.draft}
            endMs={currentSegment.endMs}
            entry={dictation.entry}
            ignoreEdgeExtras={dictation.ignoreEdgeExtras}
            onCheck={dictation.check}
            onDraftChange={dictation.updateDraft}
            onIgnoreEdgeExtrasChange={dictation.setIgnoreEdgeExtras}
            onNext={dictation.next}
            onPlay={dictation.play}
            onPrevious={dictation.previous}
            onRateChange={dictation.setRate}
            onRetry={dictation.retry}
            onReveal={dictation.reveal}
            onSkip={dictation.skip}
            rate={dictation.rate}
            sentence={currentSegment.text}
            skipped={dictation.skipped}
            startMs={currentSegment.startMs}
            total={dictation.total}
            translating={translating}
            translation={translation.translation}
            wordCount={dictation.wordCount}
          />
        </div>
      </section>
    );
  }

  // Xem has no transport, recorder or rating footer — only a playback hint.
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

  const activeIndex =
    view.segments?.findIndex(
      (segment) => segment.id === view.activeSegmentId,
    ) ?? -1;
  const segmentRange = range?.source === 'segment' ? range : null;

  return (
    <GuidedDrillCard
      activeIndex={activeIndex}
      activeTakeId={activeTake?.id ?? null}
      canRecord={canRecord}
      controlsDisabled={controlsDisabled}
      cue={segmentRange ? panel.cue : null}
      disabledReason={disabledReason}
      drillPhase={drill.state.phase}
      loopPhase={view.loopPhase}
      manualDisabled={manualDisabled}
      nextAvailable={nextRiffId !== null}
      onNext={handleNext}
      onOpenManual={handleOpenManual}
      onOpenMicSettings={recorder.openSettings}
      onRecordInSidePanel={onRecordInSidePanel}
      onPlay={handlePlay}
      onPlaySequence={() => {
        if (!controlsDisabled) {
          void aba.playSequence();
        }
      }}
      onPlayTake={handlePlayTake}
      onRate={handleRate}
      onRateChange={session.setRate}
      onRateCommit={session.commitRate}
      onRecord={handleRecord}
      onRetry={handleRetry}
      onSelectTake={handleSelectTake}
      onStop={() => {
        aba.cancel();
        void session.stopRiff();
      }}
      onStopRecord={recorder.stop}
      onTake2={handleTake2}
      playback={{
        stage: aba.stage,
        running: aba.running,
        error: aba.error,
      }}
      range={
        range
          ? {
              startMs: range.startMs,
              endMs: range.endMs,
              source: range.source,
            }
          : null
      }
      rate={view.rate}
      rating={drill.state.rating}
      ratingDisabled={ratingDisabled}
      recorder={{
        stage: recorder.stage,
        elapsedMs: recorder.elapsedMs,
        autoStopMs: recorder.autoStopMs,
        error: recorder.error,
        micBlocked: recorder.micBlocked,
        audioWarning: recorder.audioWarning,
      }}
      reviewed={drill.state.reviewed}
      sentenceText={segmentRange ? (activeSegment?.text ?? null) : null}
      sentenceTranslation={
        segmentRange ? (translation.translation ?? null) : null
      }
      takeNumber={drill.state.take}
      takes={recorder.takes}
      total={view.segments?.length ?? 0}
    />
  );
}
