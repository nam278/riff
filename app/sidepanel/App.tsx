import {
  Clapperboard,
  Eye,
  Radio,
  Settings2,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useShallow } from 'zustand/react/shallow';

import { EmptyState } from '@/components/EmptyState';
import { ModeToggle } from '@/components/ModeToggle';
import { DrillControls } from '@/features/drill/components/DrillControls';
import { TakeReview } from '@/features/drill/components/TakeReview';
import { LookupCard } from '@/features/lookup/components/LookupCard';
import { VideoHeader } from '@/features/session/components/VideoHeader';
import { SettingsDialog } from '@/features/settings/components/SettingsDialog';
import { SegmentList } from '@/features/transcript/components/SegmentList';
import { TranslationBar } from '@/components/TranslationBar';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cueForText } from '@/lib/cues';
import {
  PRACTICE_MODE_CAPABILITIES,
  playingSegmentId,
  type PracticeMode,
} from '@/lib/modes';
import { recorderErrorMessage } from '@/lib/recorder';
import { cn } from '@/lib/utils';

import { ManualAbPanel } from '@/features/drill/components/ManualAbPanel';
import { useAbaPlayback } from '@/features/drill/hooks/useAbaPlayback';
import { useDrill } from '@/features/drill/hooks/useDrill';
import { useRecorder } from '@/features/drill/hooks/useRecorder';
import { useLookupPreference } from '@/features/lookup/hooks/useLookupPreference';
import { useTextLookup } from '@/features/lookup/hooks/useTextLookup';
import { SavedVideosDialog } from '@/features/session/components/SavedVideosDialog';
import { useProgressPersistence } from '@/features/session/hooks/useProgressPersistence';
import { useRiffSession } from '@/features/session/hooks/useRiffSession';
import { useThemePreference } from '@/features/settings/hooks/useThemePreference';
import { useAutoScrollPreference } from '@/features/transcript/hooks/useAutoScrollPreference';
import { useRiffTranslation } from '@/features/translation/hooks/useRiffTranslation';
import { useSegmentTranslations } from '@/features/translation/hooks/useSegmentTranslations';
import { useTranslationPreference } from '@/features/translation/hooks/useTranslationPreference';
import { usePracticeModePreference } from './hooks/usePracticeModePreference';
import {
  canStartRecording,
  canStartTake2,
  countPracticed,
  nextSegmentId,
  selectActiveSegment,
  selectLoopRange,
  transcriptFailureCopy,
} from './rules';
import { useRiffStore } from './store';

function LoadingRiffs() {
  return (
    <div aria-busy="true" aria-label="Đang tải phụ đề" className="flex flex-col gap-2">
      <p className="text-[11px] font-black tracking-[0.14em] text-muted-foreground uppercase">
        Đang tải phụ đề…
      </p>
      {[0, 1, 2, 3].map((row) => (
        <Skeleton
          className="h-[74px] w-full rounded-lg border-2 border-foreground/20"
          key={row}
        />
      ))}
    </div>
  );
}

export default function App() {
  const modePreference = usePracticeModePreference();
  const mode = modePreference.mode;
  const modeCapabilities = PRACTICE_MODE_CAPABILITIES[mode];
  const autoScrollPreference = useAutoScrollPreference();
  const lookupPreference = useLookupPreference();
  const session = useRiffSession(mode);
  useProgressPersistence();
  const { theme, style: themeStyle, setTheme, setStyle } = useThemePreference();
  const translationPreference = useTranslationPreference();
  const [manualOpen, setManualOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const view = useRiffStore(
    useShallow((state) => ({
      status: state.status,
      tabId: state.tabId,
      videoId: state.videoId,
      video: state.video,
      segments: state.segments,
      failure: state.failure,
      routeError: state.routeError,
      currentTimeMs: state.currentTimeMs,
      durationMs: state.durationMs,
      paused: state.paused,
      isAd: state.isAd,
      isLive: state.isLive,
      transcriptLoading: state.transcriptLoading,
      activeSegmentId: state.activeSegmentId,
      activeMarkId: state.activeMarkId,
      rangeSource: state.rangeSource,
      manualDraft: state.manualDraft,
      rate: state.rate,
      loopPhase: state.loopPhase,
      loopDoneCount: state.loopDoneCount,
      progress: state.progress,
    })),
  );

  useEffect(() => {
    if (view.videoId === null || view.status !== 'ready') {
      setManualOpen(false);
    }
  }, [view.videoId, view.status]);

  const range = useMemo(
    () => selectLoopRange(view),
    [
      view.activeMarkId,
      view.activeSegmentId,
      view.manualDraft,
      view.rangeSource,
      view.segments,
    ],
  );
  const practiced = countPracticed(view.progress, view.segments);
  const riffCount = view.segments?.length ?? 0;
  const activeIndex = view.segments
    ? view.segments.findIndex((segment) => segment.id === view.activeSegmentId)
    : -1;
  const rangeLabel = !range
    ? 'Chưa chọn riff'
    : range.source === 'manual'
      ? 'A/B thủ công'
      : activeIndex >= 0
        ? `Câu ${activeIndex + 1}`
        : 'Riff';

  const controlsDisabled =
    view.isAd || view.isLive || view.status === 'live-unsupported' || view.videoId === null;
  const manualDisabled =
    controlsDisabled ||
    view.status === 'loading' ||
    view.transcriptLoading ||
    view.videoId === null;

  const activeSegment = useMemo(
    () => selectActiveSegment(view),
    [view.segments, view.activeSegmentId],
  );
  const watchSegmentId = useMemo(
    () =>
      mode === 'watch'
        ? playingSegmentId(view.segments, view.currentTimeMs)
        : null,
    [mode, view.currentTimeMs, view.segments],
  );
  const displayActiveId =
    mode === 'watch'
      ? (watchSegmentId ?? view.activeSegmentId)
      : view.activeSegmentId;
  const displayActiveSegment = useMemo(
    () =>
      view.segments && displayActiveId
        ? (view.segments.find((segment) => segment.id === displayActiveId) ??
          null)
        : null,
    [displayActiveId, view.segments],
  );
  const lookup = useTextLookup({
    enabled: lookupPreference.enabled,
    selection: lookupPreference.selection,
    doubleClick: lookupPreference.doubleClick,
    autoOpen: lookupPreference.autoOpen,
    videoId: view.videoId,
  });
  const translationText =
    translationPreference.enabled &&
    displayActiveSegment &&
    displayActiveSegment.text.trim().length > 0
      ? displayActiveSegment.text
      : null;
  const translationRange = displayActiveSegment
    ? {
        startMs: displayActiveSegment.startMs,
        endMs: displayActiveSegment.endMs,
      }
    : null;
  const translation = useRiffTranslation({
    enabled: translationPreference.enabled,
    source: translationPreference.source,
    text: translationText,
    range: translationRange,
    videoId: view.videoId,
    tabId: view.tabId,
  });
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const handleVisibleChange = useCallback((ids: string[]) => {
    setVisibleIds(ids);
  }, []);
  const segmentTranslations = useSegmentTranslations({
    enabled: translationPreference.enabled,
    source: translationPreference.source,
    resolvedSource: translation.activeSource,
    activeStatus: translation.status,
    videoId: view.videoId,
    segments: view.segments ?? [],
    activeId: displayActiveSegment?.id ?? null,
    visibleIds,
    youtubeCues: translation.cues,
    activeTranslation: translation.translation,
  });
  const riffDurationMs = range ? range.endMs - range.startMs : 0;
  const drill = useDrill(view.loopPhase, view.loopDoneCount);
  const recorder = useRecorder({
    riffDurationMs,
    disabled: controlsDisabled || range === null,
    onDrillEvent: drill.dispatch,
    onRecordingAborted: drill.rearm,
    stopVideo: session.stopRiff,
  });
  const aba = useAbaPlayback({
    range: range ? { startMs: range.startMs, endMs: range.endMs } : null,
    rate: view.rate,
    take: recorder.activeTake,
    onDone: drill.reviewDone,
    stopLoop: session.stopLoopIfNeeded,
    playRangeOnce: session.playRangeOnce,
  });
  const cue = useMemo(
    () => (activeSegment ? cueForText(activeSegment.text) : null),
    [activeSegment],
  );
  const nextRiffId = nextSegmentId(view.segments, view.activeSegmentId);

  const lastVideoIdRef = useRef(view.videoId);
  useEffect(() => {
    if (lastVideoIdRef.current === view.videoId) {
      return;
    }
    lastVideoIdRef.current = view.videoId;
    drill.videoChanged();
    aba.cancel();
    recorder.reset();
  }, [view.videoId, drill.videoChanged, aba.cancel, recorder.reset]);

  const canRecord = canStartRecording({
    controlsDisabled,
    hasRange: range !== null,
    recorderActive: recorder.active,
    abaRunning: aba.running,
    micBlocked: recorder.micBlocked,
    drillPhase: drill.state.phase,
    recordingStarted: drill.state.recordingStarted,
    resumePhase: drill.state.resumePhase,
  });

  const recordHint = recorder.micBlocked
    ? null
    : recorder.stage === 'permission'
      ? 'Đang chờ cấp quyền micro…'
      : recorder.stage === 'waiting-pause'
        ? 'Đang dừng video trước khi thu…'
        : recorder.stage === 'arming'
          ? 'Đang khởi động micro…'
          : recorder.stage === 'saving'
            ? 'Đang lưu bản ghi…'
            : recorder.stage === 'recording'
              ? 'Đang thu — bấm Dừng khi nói xong.'
              : aba.running
                ? 'Đang phát cặp A/B/A — đợi xong rồi ghi.'
                : drill.state.phase === 'recording' && !drill.state.recordingStarted
                  ? 'Riff đã dừng — bấm Ghi âm để nói.'
                  : drill.state.phase === 'take2'
                    ? 'Lượt ghi thứ 2 — bấm Ghi âm.'
                    : drill.state.phase === 'reviewing' && !drill.state.reviewed
                      ? 'Nghe cặp A/B/A rồi chọn Đạt hoặc Chưa.'
                      : drill.state.phase === 'reviewing' && drill.state.reviewed
                        ? 'Chọn Đạt nếu ổn, Chưa nếu muốn luyện lại.'
                        : drill.state.phase === 'rated'
                          ? drill.state.rating === 'good'
                            ? 'Đạt — chọn Câu tiếp trong thẻ Bản ghi.'
                            : 'Chưa — bấm Luyện lại trong thẻ Bản ghi.'
                          : recorder.error
                            ? recorderErrorMessage(recorder.error)
                            : null;

  const ratingDisabled =
    controlsDisabled ||
    range === null ||
    aba.running ||
    !(drill.state.phase === 'reviewing' && drill.state.reviewed);

  const handleModeChange = (next: PracticeMode) => {
    if (next === mode) {
      return;
    }
    // A mode switch is a context change: drop any armed/recording take, stop
    // A/B/A audio and reset the drill, but never seek the video.
    aba.cancel();
    recorder.reset();
    drill.cancel();
    lookup.close();
    setManualOpen(false);
    modePreference.setMode(next);

    if (next === 'watch') {
      void session.stopLoopIfNeeded();
      // Xem should feel like YouTube, not inherit the riff practice speed.
      session.setVideoRate(1);
    } else {
      // Luyện owns the video while the learner picks a sentence.
      void session.stopRiff();
    }
  };

  const handleSelectRiff = (segmentId: string) => {
    if (recorder.active) {
      toast.info('Đang thu — dừng bản ghi trước khi đổi câu.');
      return;
    }
    aba.cancel();
    recorder.clearTakes();
    if (drill.state.phase === 'recording' || drill.state.phase === 'take2') {
      // SELECT_RIFF deliberately refuses while the recorder is armed; moving
      // to another riff means leaving that armed attempt.
      drill.cancel();
    }
    drill.startRiff(segmentId);
    void session.selectRiff(segmentId);
  };

  const handleSegmentSelect = (segmentId: string) => {
    if (modeCapabilities.drill) {
      handleSelectRiff(segmentId);
      return;
    }
    if (recorder.active) {
      toast.info('Đang thu — dừng bản ghi trước khi tua.');
      return;
    }
    aba.cancel();
    void session.seekToSegment(segmentId);
  };

  const handlePlay = () => {
    if (recorder.active || aba.running) {
      return;
    }
    const startingFresh =
      drill.state.phase === 'idle' ||
      drill.state.phase === 'next' ||
      drill.state.phase === 'rated' ||
      drill.state.phase === 'error';
    if (startingFresh && range) {
      aba.cancel();
      recorder.clearTakes();
      drill.startRiff(range.id);
    }
    void session.playRiff();
  };

  const handleRecord = () => {
    if (recorder.canStop) {
      recorder.stop();
      return;
    }
    if (!canRecord) {
      return;
    }
    if (drill.state.phase === 'error' && !recorder.micBlocked) {
      // A hardware/temporary failure is retryable without a grant.
      drill.micGranted();
    }
    // A/B/A must not play into the take. Cancelling bumps its run id, pauses
    // the take `<audio>`, and stops the sequence before the closing original;
    // the mic path additionally stops the video before recording starts.
    aba.cancel();
    void recorder.start();
  };

  const handleTake2 = () => {
    if (
      !canStartTake2({
        recorderActive: recorder.active,
        abaRunning: aba.running,
        drillPhase: drill.state.phase,
        reviewed: drill.state.reviewed,
        rating: drill.state.rating,
        take: drill.state.take,
        takeCount: recorder.takes.length,
      })
    ) {
      return;
    }
    aba.cancel();
    drill.take2();
    void recorder.start();
  };

  const handleRate = (rating: 'good' | 'again') => {
    if (
      aba.running ||
      drill.state.phase !== 'reviewing' ||
      !drill.state.reviewed ||
      range === null
    ) {
      return;
    }
    drill.rate(rating);
    session.rateRiff(range.id, rating);
  };

  const handleRetry = () => {
    if (drill.state.phase !== 'rated' || range === null) {
      return;
    }
    aba.cancel();
    recorder.clearTakes();
    drill.startRiff(range.id);
    if (view.rangeSource === 'segment' && view.activeSegmentId) {
      void session.selectRiff(view.activeSegmentId);
    } else {
      void session.playRiff();
    }
  };

  const handleNext = () => {
    if (drill.state.phase !== 'rated' || nextRiffId === null) {
      return;
    }
    aba.cancel();
    recorder.clearTakes();
    drill.next(nextRiffId);
    drill.startRiff(nextRiffId);
    void session.selectRiff(nextRiffId);
  };

  const resetForRangeChange = (): boolean => {
    if (recorder.active) {
      toast.info('Đang thu — dừng bản ghi trước khi đổi mốc.');
      return false;
    }
    aba.cancel();
    recorder.clearTakes();
    drill.cancel();
    return true;
  };

  const handleSetPointA = () => {
    if (resetForRangeChange()) {
      void session.setPointA();
    }
  };
  const handleSetPointB = () => {
    if (resetForRangeChange()) {
      void session.setPointB();
    }
  };
  const handleNudgePoint = (which: 'a' | 'b', deltaMs: number) => {
    if (resetForRangeChange()) {
      session.nudgePoint(which, deltaMs);
    }
  };
  const handlePlayManual = () => {
    if (recorder.active) {
      return;
    }
    aba.cancel();
    recorder.clearTakes();
    if (range) {
      drill.startRiff(range.id);
    }
    void session.playManual();
  };
  const handleSaveMark = () => {
    if (resetForRangeChange()) {
      void session.saveMark();
    }
  };
  const handleSelectMark = (markId: string) => {
    if (resetForRangeChange()) {
      void session.selectMark(markId);
    }
  };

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
      onNext={handleNext}
      onOpenMicSettings={recorder.openSettings}
      onPlayAba={() => {
        void aba.play();
      }}
      onRetry={handleRetry}
      onStopRecord={recorder.stop}
      onTake2={handleTake2}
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

  const disabledReason = view.isAd
    ? 'Đang quảng cáo — loop tạm dừng.'
    : view.isLive || view.status === 'live-unsupported'
      ? 'Video live chưa hỗ trợ.'
      : view.videoId === null
        ? 'Mở một video YouTube để bắt đầu.'
        : range === null
          ? 'Chọn một riff hoặc đặt A/B bên dưới.'
          : null;

  const headerLoading =
    !view.video && (view.status === 'loading' || view.transcriptLoading);
  const showVideoHeader =
    view.video !== null || view.videoId !== null || headerLoading;
  const badge =
    view.status === 'manual'
      ? 'A/B'
      : view.video
        ? view.video.track === 'asr'
          ? 'EN · ASR'
          : 'EN · thủ công'
        : '—';
  const thumbnailUrl =
    view.video?.thumbnailUrl ??
    (view.videoId ? `https://i.ytimg.com/vi/${view.videoId}/mqdefault.jpg` : null);

  const failureCopy = view.failure ? transcriptFailureCopy(view.failure) : null;
  const showTranslationStatus =
    translationPreference.enabled &&
    (translation.action !== null ||
      translation.hint !== null ||
      (translation.label.length > 0 && translation.status !== 'ready'));

  const handleOpenManual = () => {
    if (view.status === 'manual') {
      document
        .getElementById('manual-ab-inline')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setManualOpen(true);
  };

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

  const content = (() => {
    if (view.status === 'no-youtube-tab') {
      return <EmptyState kind="no-youtube-tab" onRetry={session.refresh} />;
    }
    if (view.status === 'content-unavailable') {
      return <EmptyState kind="content-unavailable" onRetry={session.refresh} />;
    }
    if (view.status === 'no-video') {
      return <EmptyState kind="no-video" onRetry={session.refresh} />;
    }
    if (view.status === 'live-unsupported' || view.isLive) {
      return (
        <Alert
          className="comic-panel border-2 border-foreground bg-destructive/10"
          variant="destructive"
        >
          <Radio aria-hidden="true" />
          <AlertTitle className="text-sm font-black">Video live chưa hỗ trợ</AlertTitle>
          <AlertDescription className="text-sm">
            Loop cần video có thể tua. Mở một video đã phát xong hoặc bản ghi để luyện.
          </AlertDescription>
        </Alert>
      );
    }
    if (view.status === 'error') {
      return (
        <EmptyState
          detail={
            view.routeError ? `Chi tiết kỹ thuật: ${view.routeError}` : null
          }
          kind="error"
          onRetry={session.refresh}
        />
      );
    }
    if (view.status === 'loading' || view.transcriptLoading) {
      return <LoadingRiffs />;
    }
    if (view.status === 'manual') {
      if (!modeCapabilities.drill) {
        return (
          <Alert className="comic-panel border-2 border-foreground bg-secondary/50">
            <Eye aria-hidden="true" />
            <AlertTitle className="text-sm font-black">
              Xem cần phụ đề
            </AlertTitle>
            <AlertDescription className="text-sm">
              Video này không có transcript để highlight câu. Chuyển sang Luyện
              để luyện bằng A/B thủ công.
            </AlertDescription>
          </Alert>
        );
      }
      return (
        <>
          {failureAlert}
          <div id="manual-ab-inline">{manualPanel}</div>
          {takeReview}
        </>
      );
    }

    return (
      <>
        {failureAlert}
        {view.segments && view.segments.length > 0 ? (
          <SegmentList
            activeId={view.activeSegmentId}
            autoScroll={
              modeCapabilities.continuousPlayback &&
              autoScrollPreference.enabled &&
              lookup.state.status === 'idle'
            }
            deferRowClick={
              lookupPreference.enabled && lookupPreference.doubleClick
            }
            onSelect={handleSegmentSelect}
            onVisibleChange={handleVisibleChange}
            pending={segmentTranslations.pending}
            playingId={mode === 'watch' ? watchSegmentId : null}
            progress={view.progress}
            segments={view.segments}
            translations={segmentTranslations.translations}
          />
        ) : (
          <LoadingRiffs />
        )}
        {modeCapabilities.drill ? takeReview : null}
      </>
    );
  })();

  return (
    <TooltipProvider delay={250}>
      <div className="flex h-dvh w-full flex-col overflow-hidden bg-background">
        <header className="shrink-0 px-3 pt-2.5">
          <div className="mb-2 flex items-end justify-between gap-2">
            <div className="flex items-end gap-2">
              <h1 className="comic-title text-3xl leading-none">RIFF!</h1>
              <span className="comic-shadow-sm mb-0.5 flex items-center gap-1 rounded-full border-2 border-foreground bg-secondary px-2 py-0.5 text-[11px] font-black tracking-[0.12em] uppercase">
                {mode === 'watch' ? (
                  <Eye aria-hidden="true" className="size-3" />
                ) : (
                  <Sparkles aria-hidden="true" className="size-3" />
                )}
                {mode === 'watch' ? 'Đang xem' : 'Luyện nói'}
              </span>
            </div>
            <div className="flex items-center gap-1 pb-0.5">
              <SavedVideosDialog />
              <Button
                aria-label="Cài đặt"
                onClick={() => setSettingsOpen(true)}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <Settings2 aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="mb-2 flex items-center justify-between gap-2">
            <ModeToggle mode={mode} onChange={handleModeChange} />
            <span className="min-w-0 truncate text-right text-[10px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
              {modeCapabilities.hint}
            </span>
          </div>

          {showVideoHeader ? (
            <VideoHeader
              badge={badge}
              channel={view.video?.channel ?? null}
              durationMs={view.video?.durationMs ?? view.durationMs}
              loading={headerLoading}
              practiced={practiced}
              riffCount={riffCount}
              thumbnailUrl={thumbnailUrl}
              title={view.video?.title ?? null}
            />
          ) : null}

          {showTranslationStatus ? (
            <TranslationBar
              action={translation.action}
              hint={translation.hint}
              label={translation.label}
              onDownload={translation.download}
              onRetry={translation.retry}
              progress={translation.progress}
              status={translation.status}
            />
          ) : null}
        </header>

        <main className="flex min-h-0 flex-1 flex-col">
          {view.isAd ? (
            <div className="shrink-0 px-3 pt-2">
              <Alert className="comic-panel border-2 border-foreground bg-secondary/60">
                <Clapperboard aria-hidden="true" />
                <AlertTitle className="text-sm font-black">Đang quảng cáo</AlertTitle>
                <AlertDescription className="text-sm">
                  {modeCapabilities.drill
                    ? 'Loop tạm dừng. Panel sẽ chạy lại sau quảng cáo.'
                    : 'Video tiếp tục sau quảng cáo. Panel giữ nguyên câu đang xem.'}
                </AlertDescription>
              </Alert>
            </div>
          ) : null}

          <ScrollArea className="min-h-0 flex-1">
            <div className="flex min-h-full flex-col gap-3 px-3 py-3">{content}</div>
          </ScrollArea>
        </main>

        {modeCapabilities.drill ? (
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
              void aba.play();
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
        ) : (
          <div className="shrink-0 border-t-2 border-foreground bg-card px-3 py-2">
            <p className="text-[11px] leading-snug font-bold text-muted-foreground">
              {view.paused
                ? 'Video đang tạm dừng — bấm Play trên YouTube, hoặc bấm một câu để tua và phát.'
                : 'Đang phát liên tục như YouTube — bấm một câu để tua tới đó.'}
            </p>
          </div>
        )}

        <LookupCard
          onClose={lookup.close}
          onOpen={lookup.open}
          onRetry={lookup.retry}
          state={lookup.state}
        />

        <SettingsDialog
          autoScroll={autoScrollPreference.enabled}
          lookup={lookupPreference}
          onAutoScrollChange={autoScrollPreference.setEnabled}
          onOpenChange={setSettingsOpen}
          onThemeChange={setTheme}
          onThemeStyleChange={setStyle}
          open={settingsOpen}
          theme={theme}
          themeStyle={themeStyle}
          translation={{
            action: translation.action,
            download: translation.download,
            enabled: translationPreference.enabled,
            hint: translation.hint,
            label: translation.label,
            progress: translation.progress,
            retry: translation.retry,
            setEnabled: translationPreference.setEnabled,
            setSource: translationPreference.setSource,
            source: translationPreference.source,
            status: translation.status,
          }}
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

        <Toaster position="top-center" />
      </div>
    </TooltipProvider>
  );
}
