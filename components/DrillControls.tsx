import { Headphones, Mic, Play, SlidersHorizontal, Square } from 'lucide-react';

import { LoopBar } from '@/components/LoopBar';
import { Rating } from '@/components/Rating';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatTimeMs } from '@/lib/format';
import type { LoopPhase } from '@/lib/loop';
import type { GapMode } from '@/lib/storage';
import { cn } from '@/lib/utils';

type DrillControlsProps = {
  range: { startMs: number; endMs: number } | null;
  rangeLabel: string;
  phase: LoopPhase;
  repeatIndex: number;
  loopRepeats: number;
  repeats: number;
  rate: number;
  gapMode: GapMode;
  gapMs: number;
  disabled: boolean;
  disabledReason: string | null;
  recordCta: boolean;
  manualActive: boolean;
  manualDisabled?: boolean;
  onPlay: () => void;
  onStop: () => void;
  onRepeatsChange: (repeats: number) => void;
  onRateChange: (rate: number) => void;
  onRateCommit: (rate: number) => void;
  onGapModeChange: (mode: GapMode) => void;
  onOpenManual: () => void;
};

function phaseLabel(
  phase: LoopPhase,
  repeatIndex: number,
  repeats: number,
): string {
  switch (phase) {
    case 'playing':
      return `Đang phát ${Math.max(1, repeatIndex)}/${repeats}`;
    case 'gap':
      return `Tới lượt bạn ${Math.max(1, repeatIndex)}/${repeats}`;
    case 'done':
      return `Xong ${repeats} lượt`;
    default:
      return 'Sẵn sàng';
  }
}

/**
 * Pinned bottom transport. Record and rating are deliberately disabled: #9
 * owns MediaRecorder/mic and takes. No fake take or attempt is recorded here.
 */
export function DrillControls({
  range,
  rangeLabel,
  phase,
  repeatIndex,
  loopRepeats,
  repeats,
  rate,
  gapMode,
  gapMs,
  disabled,
  disabledReason,
  recordCta,
  manualActive,
  manualDisabled = false,
  onPlay,
  onStop,
  onRepeatsChange,
  onRateChange,
  onRateCommit,
  onGapModeChange,
  onOpenManual,
}: DrillControlsProps) {
  const active = phase === 'playing' || phase === 'gap';
  const effectiveRepeats = loopRepeats > 0 ? loopRepeats : repeats;
  const canPlay = range !== null && !disabled;

  return (
    <section
      aria-label="Điều khiển drill"
      className="shrink-0 border-t-2 border-foreground bg-card/95 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center gap-2">
        <Badge
          className={cn(
            'comic-shadow-sm border-2 border-foreground text-[11px] font-black',
            phase === 'gap' && 'bg-secondary text-secondary-foreground',
            phase === 'playing' && 'bg-primary text-primary-foreground',
            phase === 'done' && 'bg-accent text-accent-foreground',
            phase === 'idle' && 'bg-card text-foreground',
          )}
          variant={phase === 'playing' ? 'default' : 'secondary'}
        >
          <span aria-live="polite">{phaseLabel(phase, repeatIndex, effectiveRepeats)}</span>
        </Badge>
        <span className="min-w-0 truncate text-[11px] font-bold text-muted-foreground">
          {rangeLabel}
        </span>
        <span className="ml-auto shrink-0 font-mono text-[11px] font-bold tabular-nums">
          {range
            ? `${formatTimeMs(range.startMs)}–${formatTimeMs(range.endMs)}`
            : '—'}
        </span>
      </div>

      <div className="mt-2 flex items-stretch gap-2">
        <Button
          aria-label={active ? 'Dừng loop' : 'Phát riff'}
          className="h-11 flex-1 text-[11px] font-black tracking-[0.12em] uppercase"
          disabled={!active && !canPlay}
          onClick={active ? onStop : onPlay}
          type="button"
        >
          {active ? (
            <Square aria-hidden="true" className="size-4 fill-current" />
          ) : (
            <Play aria-hidden="true" className="size-4 fill-current" />
          )}
          {active ? 'Dừng' : 'Phát riff'}
        </Button>

        <Tooltip>
          <TooltipTrigger
            render={
              <span
                className={cn(
                  'inline-flex rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  recordCta && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                )}
                tabIndex={0}
              />
            }
          >
            <Button
              aria-label="Ghi âm — sẽ có ở bản sau"
              className="h-11 text-[11px] font-black tracking-[0.08em] uppercase"
              disabled
              type="button"
              variant="secondary"
            >
              <Mic aria-hidden="true" className="size-4" />
              Ghi âm
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Ghi âm &amp; so sánh sẽ có ở bản sau. Ghi âm sẽ dừng video trước khi thu.
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <span
                className="inline-flex rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                tabIndex={0}
              />
            }
          >
            <Button
              aria-label="Nghe cặp A/B/A — sẽ có ở bản sau"
              className="h-11"
              disabled
              size="icon-lg"
              type="button"
              variant="outline"
            >
              <Headphones aria-hidden="true" className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Nghe cặp A/B/A sẽ mở sau khi có bản ghi.
          </TooltipContent>
        </Tooltip>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <span className="text-[11px] font-black tracking-[0.12em] uppercase">Đánh giá</span>
        <Rating disabled />
        <Button
          aria-label="Mở bảng đặt A/B thủ công"
          aria-pressed={manualActive}
          className="ml-auto h-8 text-[11px] font-black tracking-[0.08em] uppercase"
          disabled={manualDisabled}
          onClick={onOpenManual}
          size="sm"
          type="button"
          variant={manualActive ? 'secondary' : 'outline'}
        >
          <SlidersHorizontal aria-hidden="true" />
          A/B
        </Button>
      </div>

      <LoopBar
        className="mt-2.5"
        disabled={disabled}
        gapMode={gapMode}
        gapMs={gapMs}
        onGapModeChange={onGapModeChange}
        onRateChange={onRateChange}
        onRateCommit={onRateCommit}
        onRepeatsChange={onRepeatsChange}
        rate={rate}
        repeats={repeats}
      />

      {disabledReason ? (
        <p className="mt-1.5 text-[11px] font-bold text-destructive" role="status">
          {disabledReason}
        </p>
      ) : null}

      {recordCta ? (
        <p className="mt-1.5 text-[11px] font-bold text-muted-foreground" role="status">
          Hết lượt — tới lượt bạn nói. Nút Ghi âm sẽ mở ở bản sau.
        </p>
      ) : null}
    </section>
  );
}
