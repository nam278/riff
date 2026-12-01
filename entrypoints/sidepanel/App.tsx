import { Clapperboard, Radio, Sparkles, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { DrillControls } from '@/components/DrillControls';
import { EmptyState } from '@/components/EmptyState';
import { SegmentList } from '@/components/SegmentList';
import { TakeReview } from '@/components/TakeReview';
import { VideoHeader } from '@/components/VideoHeader';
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
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { Toaster } from '@/components/ui/sonner';
import { ThemeToggle } from '@/components/ThemeToggle';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import { ManualAbPanel } from './ManualAbPanel';
import { useProgressPersistence } from './hooks/useProgressPersistence';
import { useRiffSession } from './hooks/useRiffSession';
import { useThemePreference } from './hooks/useThemePreference';
import {
  countPracticed,
  gapMsForRange,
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
  const session = useRiffSession();
  useProgressPersistence();
  const { theme, resolved, setTheme } = useThemePreference();
  const [manualOpen, setManualOpen] = useState(false);

  const view = useRiffStore(
    useShallow((state) => ({
      status: state.status,
      videoId: state.videoId,
      video: state.video,
      segments: state.segments,
      failure: state.failure,
      routeError: state.routeError,
      currentTimeMs: state.currentTimeMs,
      durationMs: state.durationMs,
      isAd: state.isAd,
      isLive: state.isLive,
      transcriptLoading: state.transcriptLoading,
      activeSegmentId: state.activeSegmentId,
      activeMarkId: state.activeMarkId,
      rangeSource: state.rangeSource,
      manualDraft: state.manualDraft,
      repeats: state.repeats,
      rate: state.rate,
      gapMode: state.gapMode,
      loopPhase: state.loopPhase,
      loopRepeatIndex: state.loopRepeatIndex,
      loopRepeats: state.loopRepeats,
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
  const gapMs = range ? gapMsForRange(range.startMs, range.endMs, view.gapMode) : 0;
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
      onNudge={session.nudgePoint}
      onPlay={() => {
        void session.playManual();
      }}
      onSave={() => {
        void session.saveMark();
      }}
      onSelectMark={(markId) => {
        void session.selectMark(markId);
      }}
      onSetA={session.setPointA}
      onSetB={session.setPointB}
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
      return (
        <>
          {failureAlert}
          <div id="manual-ab-inline">{manualPanel}</div>
          <TakeReview />
        </>
      );
    }

    return (
      <>
        {failureAlert}
        {view.segments && view.segments.length > 0 ? (
          <SegmentList
            activeId={view.activeSegmentId}
            onSelect={session.selectRiff}
            progress={view.progress}
            repeatsFallback={view.repeats}
            segments={view.segments}
          />
        ) : (
          <LoadingRiffs />
        )}
        <TakeReview />
      </>
    );
  })();

  return (
    <TooltipProvider delay={250}>
      <div className="mx-auto flex h-dvh w-full max-w-[400px] flex-col overflow-hidden bg-background">
        <header className="shrink-0 px-3 pt-2.5">
          <div className="mb-2 flex items-end justify-between gap-2">
            <div className="flex items-end gap-2">
              <h1 className="comic-title text-3xl leading-none">RIFF!</h1>
              <span className="comic-shadow-sm mb-0.5 flex items-center gap-1 rounded-full border-2 border-foreground bg-secondary px-2 py-0.5 text-[11px] font-black tracking-[0.12em] uppercase">
                <Sparkles aria-hidden="true" className="size-3" />
                Luyện nói
              </span>
            </div>
            <div className="flex items-center gap-1 pb-0.5">
              <span className="text-[11px] font-black tracking-[0.1em] text-muted-foreground uppercase">
                Nhắc lại
              </span>
              <ThemeToggle
                onChange={setTheme}
                resolved={resolved}
                theme={theme}
              />
            </div>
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
        </header>

        <main className="flex min-h-0 flex-1 flex-col">
          {view.isAd ? (
            <div className="shrink-0 px-3 pt-2">
              <Alert className="comic-panel border-2 border-foreground bg-secondary/60">
                <Clapperboard aria-hidden="true" />
                <AlertTitle className="text-sm font-black">Đang quảng cáo</AlertTitle>
                <AlertDescription className="text-sm">
                  Loop tạm dừng. Panel sẽ chạy lại sau quảng cáo.
                </AlertDescription>
              </Alert>
            </div>
          ) : null}

          <ScrollArea className="min-h-0 flex-1">
            <div className="flex min-h-full flex-col gap-3 px-3 py-3">{content}</div>
          </ScrollArea>
        </main>

        <DrillControls
          disabled={controlsDisabled}
          disabledReason={disabledReason}
          gapMode={view.gapMode}
          gapMs={gapMs}
          loopRepeats={view.loopRepeats}
          manualActive={view.rangeSource === 'manual'}
          manualDisabled={manualDisabled}
          onGapModeChange={session.setGapMode}
          onOpenManual={handleOpenManual}
          onPlay={() => {
            void session.playRiff();
          }}
          onRateChange={session.setRate}
          onRateCommit={session.commitRate}
          onRepeatsChange={session.setRepeats}
          onStop={() => {
            void session.stopRiff();
          }}
          phase={view.loopPhase}
          range={range}
          rangeLabel={rangeLabel}
          rate={view.rate}
          recordCta={view.loopPhase === 'done'}
          repeatIndex={view.loopRepeatIndex}
          repeats={view.repeats}
        />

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

        <Toaster position="top-center" />
      </div>
    </TooltipProvider>
  );
}
