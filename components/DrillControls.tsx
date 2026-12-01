import { AudioLines, Mic, Play, SlidersHorizontal, Square } from 'lucide-react';

import { LoopBar } from '@/components/LoopBar';
import { Rating, type RatingValue } from '@/components/Rating';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { DrillPhase } from '@/lib/drill';
import { formatTimeMs } from '@/lib/format';
import type { LoopPhase } from '@/lib/loop';
import type { RecorderStage } from '@/lib/recorder';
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
  manualActive: boolean;
  manualDisabled?: boolean;
  drillPhase: DrillPhase;
  recorderStage: RecorderStage;
  countdown: number;
  canCompare: boolean;
  compareRunning: boolean;
  canRecord: boolean;
  recordHint: string | null;
  micBlocked: boolean;
  ratingDisabled: boolean;
  ratingValue: RatingValue | null;
  onRate: (rating: RatingValue) => void;
  onPlay: () => void;
  onStop: () => void;
  onCompare: () => void;
  onRecord: () => void;
  onStopRecord: () => void;
  onRepeatsChange: (repeats: number) => void;
  onRateChange: (rate: number) => void;
  onRateCommit: (rate: number) => void;
  onGapModeChange: (mode: GapMode) => void;
  onOpenManual: () => void;
  onOpenMicSettings: () => void;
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

function recordDisabledCopy(drillPhase: DrillPhase): string {
  switch (drillPhase) {
    case 'idle':
      return 'Chọn một riff rồi phát loop trước khi ghi âm.';
    case 'listening':
    case 'loop':
      return 'Nghe hết riff trước — hết lượt mới tới lượt bạn nói.';
    case 'reviewing':
      return 'Nghe cặp A/B/A rồi chọn Đạt hoặc Chưa.';
    case 'rated':
      return 'Chọn Luyện lại hoặc Câu tiếp trong thẻ Bản ghi.';
    case 'recording':
    case 'take2':
      return 'Đang chuẩn bị micro — đợi bản ghi sẵn sàng.';
    case 'error':
      return 'Micro đang bị chặn — mở cài đặt rồi thử lại.';
    default:
      return 'Chưa tới lượt ghi âm.';
  }
}

/**
 * Pinned bottom transport. The record button works the pure `lib/drill.ts`
 * flow: it is armed only after `LOOP_DONE` (or take 2), never while the loop
 * is still playing, and never for ads/live/invalid ranges.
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
  manualActive,
  manualDisabled = false,
  drillPhase,
  recorderStage,
  countdown,
  canCompare,
  compareRunning,
  canRecord,
  recordHint,
  micBlocked,
  ratingDisabled,
  ratingValue,
  onRate,
  onPlay,
  onStop,
  onCompare,
  onRecord,
  onStopRecord,
  onRepeatsChange,
  onRateChange,
  onRateCommit,
  onGapModeChange,
  onOpenManual,
  onOpenMicSettings,
}: DrillControlsProps) {
  const active = phase === 'playing' || phase === 'gap';
  const effectiveRepeats = loopRepeats > 0 ? loopRepeats : repeats;
  const canPlay = range !== null && !disabled;
  const canStopRecording =
    recorderStage === 'countdown' || recorderStage === 'recording';
  const canCancelSetup =
    recorderStage === 'permission' ||
    recorderStage === 'waiting-pause' ||
    recorderStage === 'arming';
  const recordCta =
    canRecord &&
    (drillPhase === 'recording' || drillPhase === 'take2') &&
    recorderStage === 'idle';

  const recordLabel = canStopRecording
    ? recorderStage === 'countdown'
      ? `Huỷ ${countdown}`
      : 'Dừng thu'
    : canCancelSetup
      ? 'Huỷ'
      : recorderStage === 'saving'
        ? 'Đang lưu…'
        : 'Ghi âm';

  const recordButton = (
    <Button
      aria-label={
        canStopRecording
          ? recorderStage === 'countdown'
            ? 'Huỷ đếm ngược ghi âm'
            : 'Dừng ghi âm'
          : canCancelSetup
            ? 'Huỷ chờ cấp quyền micro'
            : recordCta
              ? 'Bắt đầu ghi âm bản nói của bạn'
              : 'Ghi âm chưa sẵn sàng'
      }
      className="h-11 text-[11px] font-black tracking-[0.08em] uppercase"
      disabled={!canRecord && !canStopRecording && !canCancelSetup}
      onClick={canStopRecording || canCancelSetup ? onStopRecord : onRecord}
      type="button"
      variant={canStopRecording || canCancelSetup ? 'destructive' : 'secondary'}
    >
      {canStopRecording || canCancelSetup ? (
        <Square aria-hidden="true" className="size-4 fill-current" />
      ) : (
        <Mic aria-hidden="true" className="size-4" />
      )}
      {recordLabel}
    </Button>
  );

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

        {canRecord || canStopRecording || canCancelSetup ? (
          <span
            className={cn(
              'inline-flex rounded-lg',
              recordCta && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
            )}
          >
            {recordButton}
          </span>
        ) : (
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  className="inline-flex rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  tabIndex={0}
                />
              }
            >
              {recordButton}
            </TooltipTrigger>
            <TooltipContent>{recordDisabledCopy(drillPhase)}</TooltipContent>
          </Tooltip>
        )}
      </div>

      <div className="mt-2 flex items-center gap-2">
        <span className="text-[11px] font-black tracking-[0.12em] uppercase">
          Đánh giá
        </span>
        <Rating
          disabled={ratingDisabled}
          onChange={onRate}
          value={ratingValue}
        />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={compareRunning ? 'Đang nghe cặp A/B/A' : 'Nghe cặp A/B/A'}
                className="ml-auto h-8"
                disabled={!canCompare || compareRunning}
                onClick={onCompare}
                size="icon-sm"
                type="button"
                variant="outline"
              />
            }
          >
            <AudioLines aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>
            {compareRunning ? 'Đang nghe cặp A/B/A' : 'Nghe cặp A/B/A'}
          </TooltipContent>
        </Tooltip>
        <Button
          aria-label="Mở bảng đặt A/B thủ công"
          aria-pressed={manualActive}
          className="h-8 text-[11px] font-black tracking-[0.08em] uppercase"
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

      {micBlocked ? (
        <div className="mt-1.5 flex items-center gap-2">
          <p className="min-w-0 flex-1 text-[11px] font-bold text-destructive" role="status">
            Micro đang bị chặn — mở cài đặt micro để cấp quyền.
          </p>
          <Button
            aria-label="Mở cài đặt micro của extension"
            className="h-7 shrink-0 text-[11px] font-black tracking-[0.06em] uppercase"
            onClick={onOpenMicSettings}
            size="sm"
            type="button"
            variant="secondary"
          >
            Cài đặt micro
          </Button>
        </div>
      ) : disabledReason ? (
        <p className="mt-1.5 text-[11px] font-bold text-destructive" role="status">
          {disabledReason}
        </p>
      ) : recordHint ? (
        <p className="mt-1.5 text-[11px] font-bold text-muted-foreground" role="status">
          {recordHint}
        </p>
      ) : null}
    </section>
  );
}
