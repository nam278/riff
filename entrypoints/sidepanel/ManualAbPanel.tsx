import { Minus, Play, Plus, Save, Scissors, Trash2 } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { LoopMark } from '@/lib/storage';
import { cn } from '@/lib/utils';

import {
  MANUAL_NUDGE_MS,
  MIN_MANUAL_SPAN_MS,
  isManualRangeValid,
  type ManualDraft,
} from './rules';
import { formatTimeMs } from './time';

type ManualAbPanelProps = {
  currentTimeMs: number;
  draft: ManualDraft;
  marks: LoopMark[];
  activeMarkId: string | null;
  disabled?: boolean;
  className?: string;
  onSetA: () => void;
  onSetB: () => void;
  onNudge: (which: 'a' | 'b', deltaMs: number) => void;
  onPlay: () => void;
  onSave: () => void;
  onSelectMark: (markId: string) => void;
  onDeleteMark: (markId: string) => void;
};

function MarkCard({
  label,
  value,
  disabled,
  onSet,
  onNudge,
}: {
  label: 'A' | 'B';
  value: number | null;
  disabled: boolean;
  onSet: () => void;
  onNudge: (deltaMs: number) => void;
}) {
  const name = label === 'A' ? 'điểm bắt đầu' : 'điểm kết thúc';

  return (
    <div className="rounded-lg border-2 border-foreground bg-muted/50 px-2 py-1.5">
      <div className="flex items-baseline justify-between gap-1">
        <span className="text-[11px] font-black tracking-[0.12em] uppercase">{label}</span>
        <span className="font-mono text-sm font-black tabular-nums">
          {value === null ? '—' : formatTimeMs(value, true)}
        </span>
      </div>

      <div className="mt-1.5 flex items-center gap-1">
        <Button
          aria-label={`Lùi ${name} 0,1 giây`}
          className="size-7"
          disabled={disabled || value === null}
          onClick={() => onNudge(-MANUAL_NUDGE_MS)}
          size="icon-sm"
          type="button"
          variant="outline"
        >
          <Minus />
        </Button>
        <Button
          aria-label={`Đặt ${name} tại thời điểm hiện tại`}
          className="h-7 flex-1 px-1 text-[11px] font-black uppercase"
          disabled={disabled}
          onClick={onSet}
          size="sm"
          type="button"
          variant="secondary"
        >
          Đặt {label}
        </Button>
        <Button
          aria-label={`Tiến ${name} 0,1 giây`}
          className="size-7"
          disabled={disabled || value === null}
          onClick={() => onNudge(MANUAL_NUDGE_MS)}
          size="icon-sm"
          type="button"
          variant="outline"
        >
          <Plus />
        </Button>
      </div>
    </div>
  );
}

/** First-class manual A/B drill surface; not an error screen. */
export function ManualAbPanel({
  currentTimeMs,
  draft,
  marks,
  activeMarkId,
  disabled = false,
  className,
  onSetA,
  onSetB,
  onNudge,
  onPlay,
  onSave,
  onSelectMark,
  onDeleteMark,
}: ManualAbPanelProps) {
  const valid = isManualRangeValid(draft);
  const missing = draft.aMs === null || draft.bMs === null;

  return (
    <Card
      aria-label="Đặt A/B thủ công"
      className={cn('comic-panel gap-2 border-2 border-foreground bg-card ring-0', className)}
      size="sm"
    >
      <CardHeader className="gap-1">
        <div className="flex items-center gap-2">
          <Scissors aria-hidden="true" className="size-4" />
          <CardTitle className="comic-title text-xl leading-none">Tự đặt A/B</CardTitle>
          <Badge
            className="border-2 border-foreground bg-accent text-[11px] font-black"
            variant="secondary"
          >
            manual
          </Badge>
          <span className="ml-auto font-mono text-[11px] font-bold tabular-nums text-muted-foreground">
            {formatTimeMs(currentTimeMs, true)}
          </span>
        </div>
        <p className="text-sm leading-snug text-muted-foreground">
          Tua video tới chỗ muốn luyện, đặt A (bắt đầu) và B (kết thúc). Riff cần dài ít
          nhất 0,5 giây.
        </p>
      </CardHeader>

      <CardContent className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <MarkCard
            disabled={disabled}
            label="A"
            onNudge={(delta) => onNudge('a', delta)}
            onSet={onSetA}
            value={draft.aMs}
          />
          <MarkCard
            disabled={disabled}
            label="B"
            onNudge={(delta) => onNudge('b', delta)}
            onSet={onSetB}
            value={draft.bMs}
          />
        </div>

        {!valid ? (
          <p className="text-[11px] font-bold text-muted-foreground" role="status">
            {missing
              ? 'Đặt đủ A và B để loop.'
              : `B phải sau A ít nhất ${(MIN_MANUAL_SPAN_MS / 1000).toString().replace('.', ',')} giây.`}
          </p>
        ) : null}

        <div className="flex gap-2">
          <Button
            className="h-9 flex-1 text-[11px] font-black tracking-[0.1em] uppercase"
            disabled={disabled || !valid}
            onClick={onPlay}
            type="button"
          >
            <Play aria-hidden="true" className="fill-current" />
            Loop A/B
          </Button>
          <Button
            className="h-9 flex-1 text-[11px] font-black tracking-[0.1em] uppercase"
            disabled={disabled || !valid}
            onClick={onSave}
            type="button"
            variant="secondary"
          >
            <Save aria-hidden="true" />
            Lưu mark
          </Button>
        </div>

        {marks.length > 0 ? (
          <div className="pt-1">
            <p className="text-[11px] font-black tracking-[0.12em] uppercase">Mark đã lưu</p>
            <ul className="mt-1 flex flex-col gap-1">
              {marks.map((mark) => {
                const active = mark.id === activeMarkId;
                return (
                  <li className="flex items-center gap-1.5" key={mark.id}>
                    <Button
                      aria-label={`Phát mark ${formatTimeMs(mark.startMs)} đến ${formatTimeMs(
                        mark.endMs,
                      )}`}
                      aria-pressed={active}
                      className={cn(
                        'h-8 flex-1 justify-start px-2 font-mono text-[11px] font-bold tabular-nums',
                        active && 'bg-secondary',
                      )}
                      disabled={disabled}
                      onClick={() => onSelectMark(mark.id)}
                      size="sm"
                      type="button"
                      variant={active ? 'secondary' : 'outline'}
                    >
                      <Play aria-hidden="true" className="size-3 fill-current" />
                      {formatTimeMs(mark.startMs, true)}–{formatTimeMs(mark.endMs, true)}
                    </Button>

                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            aria-label={`Xoá mark ${formatTimeMs(mark.startMs)}`}
                            disabled={disabled}
                            size="icon-sm"
                            type="button"
                            variant="ghost"
                          />
                        }
                      >
                        <Trash2 />
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Xoá mark A/B?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Mark {formatTimeMs(mark.startMs, true)}–
                            {formatTimeMs(mark.endMs, true)} sẽ bị xoá khỏi tiến độ video này.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Giữ lại</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-destructive text-destructive-foreground"
                            onClick={() => onDeleteMark(mark.id)}
                          >
                            Xoá mark
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
