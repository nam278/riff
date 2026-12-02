import { Clapperboard, Eye, Radio } from 'lucide-react';
import type { ReactNode } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DictationEmptyState } from '@/features/dictation/components/DictationEmptyState';
import { DictationPlaceholderCard } from '@/features/dictation/components/DictationPlaceholderCard';
import { PanelLookupInput } from '@/features/lookup/components/PanelLookupInput';
import { SegmentList } from '@/features/transcript/components/SegmentList';

import type { PanelController } from '../use-panel-controller';
import { LoadingRiffs } from './loading-riffs';

type PanelContentProps = {
  panel: PanelController;
  failureAlert: ReactNode;
  manualPanel: ReactNode;
  takeReview: ReactNode;
};

export function PanelContent({
  panel,
  failureAlert,
  manualPanel,
  takeReview,
}: PanelContentProps) {
  const {
    autoScrollPreference,
    btw,
    handleSegmentSelect,
    handleVisibleChange,
    lookup,
    lookupPreference,
    modeCapabilities,
    segmentTranslations,
    session,
    view,
    watchSegmentId,
  } = panel;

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
      if (modeCapabilities.dictation) {
        return (
          <DictationEmptyState
            onSwitchToPractice={() => panel.handleModeChange('practice')}
          />
        );
      }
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

    if (modeCapabilities.dictation) {
      return (
        <>
          {failureAlert}
          <DictationPlaceholderCard />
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
              lookup.cards.length === 0
            }
            deferRowClick={
              lookupPreference.enabled && lookupPreference.doubleClick
            }
            onSelect={handleSegmentSelect}
            onVisibleChange={handleVisibleChange}
            pending={segmentTranslations.pending}
            playingId={
              modeCapabilities.continuousPlayback ? watchSegmentId : null
            }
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

      {lookupPreference.enabled || btw.enabled ? (
        <PanelLookupInput
          btwEnabled={btw.enabled}
          lookupEnabled={lookupPreference.enabled}
          onBtw={btw.openWith}
          onSubmit={lookup.submitRoot}
        />
      ) : null}

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex min-h-full flex-col gap-3 px-3 py-3">{content}</div>
      </ScrollArea>
    </main>
  );
}
