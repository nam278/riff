import { Mic, ShieldAlert, Square } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { formatTime } from '@/lib/format';
import {
  type RecorderError,
  type RecorderStage,
  recorderErrorMessage,
} from '@/lib/recorder';
import { cn } from '@/lib/utils';

type RecorderProps = {
  stage: RecorderStage;
  countdown: number;
  elapsedMs: number;
  autoStopMs: number;
  error: RecorderError | null;
  micBlocked: boolean;
  onStop: () => void;
  onOpenMicSettings: () => void;
};

function stageLabel(stage: RecorderStage, countdown: number): string {
  switch (stage) {
    case 'permission':
      return 'Đang chờ cấp quyền micro…';
    case 'waiting-pause':
      return 'Đang dừng video trước khi thu…';
    case 'arming':
      return 'Đang khởi động micro…';
    case 'countdown':
      return `Đếm ngược ${countdown}…`;
    case 'recording':
      return 'Đang thu';
    case 'saving':
      return 'Đang lưu bản ghi…';
    default:
      return 'Chưa thu';
  }
}

/**
 * Compact recording status inside the take card. The transport button starts
 * the recorder; this block explains what the recorder is doing, shows elapsed
 * time against the auto-stop cap, and offers the only stop/deny actions.
 */
export function Recorder({
  stage,
  countdown,
  elapsedMs,
  autoStopMs,
  error,
  micBlocked,
  onStop,
  onOpenMicSettings,
}: RecorderProps) {
  const active = stage !== 'idle';
  const canStop =
    stage === 'countdown' ||
    stage === 'recording' ||
    stage === 'permission' ||
    stage === 'waiting-pause' ||
    stage === 'arming';
  const showBlocked = micBlocked && stage === 'idle';

  if (!active && !error && !showBlocked) {
    return null;
  }

  return (
    <div
      className={cn(
        'rounded-lg border-2 border-foreground px-2.5 py-2',
        showBlocked || error ? 'bg-destructive/10' : 'bg-muted/50',
      )}
    >
      <div className="flex items-center gap-2">
        {showBlocked || error ? (
          <ShieldAlert aria-hidden="true" className="size-4 shrink-0 text-destructive" />
        ) : (
          <Mic aria-hidden="true" className="size-4 shrink-0" />
        )}
        <p aria-live="polite" className="min-w-0 flex-1 text-sm font-black">
          {showBlocked ? 'Micro đang bị chặn' : stageLabel(stage, countdown)}
        </p>
        {canStop ? (
          <Button
            aria-label={
              stage === 'recording' ? 'Dừng ghi âm' : 'Huỷ bản ghi đang chuẩn bị'
            }
            className="h-8 text-[11px] font-black tracking-[0.08em] uppercase"
            onClick={onStop}
            size="sm"
            type="button"
            variant="destructive"
          >
            <Square aria-hidden="true" className="size-3.5 fill-current" />
            {stage === 'recording' ? 'Dừng' : 'Huỷ'}
          </Button>
        ) : null}
      </div>

      {stage === 'countdown' ? (
        <p
          aria-label={`Bắt đầu nói sau ${countdown} giây`}
          className="comic-title mt-1 text-4xl leading-none tabular-nums"
        >
          {countdown}
        </p>
      ) : null}

      {stage === 'recording' || stage === 'saving' ? (
        <div className="mt-1.5 flex items-center gap-2">
          <Progress
            aria-label="Thời lượng bản ghi"
            className={cn(
              'min-w-0 flex-1 gap-0',
              '[&_[data-slot=progress-track]]:h-2 [&_[data-slot=progress-track]]:border-2',
              '[&_[data-slot=progress-track]]:border-foreground [&_[data-slot=progress-track]]:bg-card',
              '[&_[data-slot=progress-indicator]]:bg-primary',
            )}
            max={Math.max(1, autoStopMs)}
            value={Math.min(elapsedMs, autoStopMs)}
          />
          <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums">
            {formatTime(elapsedMs / 1000)} / {formatTime(autoStopMs / 1000)}
          </span>
        </div>
      ) : null}

      {showBlocked || error ? (
        <p className="mt-1 text-[11px] font-bold text-destructive">
          {error ? recorderErrorMessage(error) : 'Chrome đang chặn micro của extension.'}
        </p>
      ) : null}

      {showBlocked ? (
        <Button
          className="mt-2 h-8 w-full text-[11px] font-black tracking-[0.08em] uppercase"
          onClick={onOpenMicSettings}
          size="sm"
          type="button"
          variant="secondary"
        >
          Mở cài đặt micro
        </Button>
      ) : null}

      {stage === 'recording' ? (
        <p className="mt-1 text-[11px] font-bold text-muted-foreground">
          Bản ghi chỉ nằm trên máy và mất khi đóng panel.
        </p>
      ) : null}
    </div>
  );
}
