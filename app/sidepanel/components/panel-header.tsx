import { Eye, Headphones, Settings2, Sparkles, type LucideIcon } from 'lucide-react';

import { ModeToggle } from '@/components/ModeToggle';
import { TranslationBar } from '@/components/TranslationBar';
import { Button } from '@/components/ui/button';
import { SavedVideosDialog } from '@/features/session/components/SavedVideosDialog';
import { VideoHeader } from '@/features/session/components/VideoHeader';
import { headerProgress } from '@/features/session/header-progress';
import type { PracticeMode } from '@/lib/modes';

import type { PanelController } from '../use-panel-controller';

type PanelHeaderProps = {
  panel: PanelController;
};

const MODE_ICONS: Record<PracticeMode, LucideIcon> = {
  watch: Eye,
  practice: Sparkles,
  dictation: Headphones,
};

export function PanelHeader({ panel }: PanelHeaderProps) {
  const {
    badge,
    dictation,
    handleModeChange,
    headerLoading,
    mode,
    modeCapabilities,
    practiced,
    riffCount,
    setSettingsOpen,
    showTranslationStatus,
    showVideoHeader,
    thumbnailUrl,
    translation,
    view,
  } = panel;

  const ModeIcon = MODE_ICONS[mode];
  const progress = headerProgress({
    drill: modeCapabilities.drill,
    dictation: modeCapabilities.dictation,
    practiced,
    riffCount,
    attempted: dictation.summary.attempted,
    total: dictation.summary.total,
  });

  return (
    <header className="shrink-0 px-3 pt-2.5">
      <div className="mb-2 flex items-end justify-between gap-2">
        <div className="flex items-end gap-2">
          <h1 className="comic-title text-3xl leading-none">RIFF!</h1>
          <span className="comic-shadow-sm mb-0.5 flex items-center gap-1 rounded-full border-2 border-foreground bg-secondary px-2 py-0.5 text-[11px] font-black tracking-[0.12em] uppercase">
            <ModeIcon aria-hidden="true" className="size-3" />
            {modeCapabilities.badge}
          </span>
        </div>
        <div className="flex items-center gap-1 pb-0.5">
          <SavedVideosDialog onBeforeRemove={panel.forgetVideo} />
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
          progress={progress}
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
  );
}
