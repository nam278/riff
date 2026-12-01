import { Check, Headphones, RotateCcw, SkipForward, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Recorder } from '@/components/Recorder';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  CUE_TAG_LABELS,
  cueHint,
  type Cue,
  type CueKind,
} from '@/lib/cues';
import type { DrillPhase, DrillRating } from '@/lib/drill';
import { formatTime } from '@/lib/format';
import {
  compareTakeDuration,
  type RecorderError,
  type RecorderStage,
  type Take,
} from '@/lib/recorder';
import { cn } from '@/lib/utils';
import { canStartTake2, retryFocusHint } from '@/entrypoints/sidepanel/rules';

type RecorderView = {
  stage: RecorderStage;
  countdown: number;
  elapsedMs: number;
  autoStopMs: number;
  error: RecorderError | null;
  micBlocked: boolean;
};

type TakeReviewProps = {
  takes: Take[];
  activeTakeId: number | null;
  riffDurationMs: number | null;
  cue: Cue | null;
  drillPhase: DrillPhase;
  takeNumber: 1 | 2 | null;
  reviewed: boolean;
  rating: DrillRating | null;
  nextAvailable: boolean;
  abaRunning: boolean;
  abaStage: 'idle' | 'original' | 'take';
  abaError: string | null;
  audioWarning: string | null;
  recorder: RecorderView;
  onPlayAba: () => void;
  onTake2: () => void;
  onRetry: () => void;
  onNext: () => void;
  onStopRecord: () => void;
  onOpenMicSettings: () => void;
};

function abaLabel(stage: 'idle' | 'original' | 'take'): string {
  switch (stage) {
    case 'original':
      return 'Đang nghe bản gốc…';
    case 'take':
      return 'Đang nghe bản ghi…';
    default:
      return 'Nghe cặp A/B/A';
  }
}

/**
 * Session-only takes, A/B/A playback and the post-review decisions. Rating
 * itself stays in the pinned transport; this card explains what is ready and
 * offers "bản 2", "Luyện lại" and "Câu tiếp".
 */
export function TakeReview({
  takes,
  activeTakeId,
  riffDurationMs,
  cue,
  drillPhase,
  takeNumber,
  reviewed,
  rating,
  nextAvailable,
  abaRunning,
  abaStage,
  abaError,
  audioWarning,
  recorder,
  onPlayAba,
  onTake2,
  onRetry,
  onNext,
  onStopRecord,
  onOpenMicSettings,
}: TakeReviewProps) {
  const [reasons, setReasons] = useState<CueKind[]>([]);
  const activeTake = takes.find((take) => take.id === activeTakeId) ?? null;
  const delta =
    activeTake && riffDurationMs && riffDurationMs > 0
      ? compareTakeDuration(activeTake.durationMs, riffDurationMs)
      : null;
  const canPlayAba =
    takes.length > 0 && abaStage === 'idle' && recorder.stage === 'idle';
  const take2Eligible =
    drillPhase === 'reviewing' &&
    reviewed &&
    rating === null &&
    takeNumber === 1 &&
    takes.length === 1;
  const canTake2 =
    take2Eligible &&
    canStartTake2({
      recorderActive: recorder.stage !== 'idle',
      abaRunning,
      drillPhase,
      reviewed,
      rating,
      take: takeNumber,
      takeCount: takes.length,
    });

  useEffect(() => {
    if (rating !== 'again') {
      return;
    }
    setReasons(cue ? [cue.kind] : []);
  }, [rating, cue]);

  return (
    <Card
      className="comic-panel gap-2 border-2 border-foreground bg-card ring-0"
      size="sm"
    >
      <CardHeader className="gap-1">
        <div className="flex items-center gap-2">
          <CardTitle className="comic-title text-xl leading-none">
            Bản ghi &amp; so sánh
          </CardTitle>
          <Badge
            className="border-2 border-foreground bg-secondary text-[11px] font-black"
            variant="secondary"
          >
            {takes.length === 0 ? 'Chưa ghi âm' : `${takes.length}/2 bản ghi`}
          </Badge>
        </div>
        <p className="text-sm leading-snug text-muted-foreground">
          Bản ghi chỉ nằm trên máy, trong phiên này; không gửi đi và mất khi đóng
          panel. Video dừng trước khi thu để không lẫn tiếng gốc.
        </p>
      </CardHeader>

      <CardContent className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((index) => {
            const take = takes[index];
            const active = take !== undefined && take.id === activeTakeId;
            return (
              <div
                className={cn(
                  'rounded-lg border-2 px-2 py-1.5',
                  take
                    ? active
                      ? 'border-foreground bg-secondary/60'
                      : 'border-foreground/50 bg-card'
                    : 'border-dashed border-foreground/30 bg-muted/40',
                )}
                key={index}
              >
                <p className="flex items-center gap-1 text-[11px] font-black tracking-[0.12em] uppercase">
                  Bản ghi {index + 1}
                  {active ? (
                    <Sparkles aria-hidden="true" className="size-3" />
                  ) : null}
                </p>
                <p className="font-mono text-sm font-black tabular-nums">
                  {take ? formatTime(take.durationMs / 1000) : 'Chưa ghi âm'}
                </p>
              </div>
            );
          })}
        </div>

        <Recorder
          autoStopMs={recorder.autoStopMs}
          countdown={recorder.countdown}
          elapsedMs={recorder.elapsedMs}
          error={recorder.error}
          micBlocked={recorder.micBlocked}
          onOpenMicSettings={onOpenMicSettings}
          onStop={onStopRecord}
          stage={recorder.stage}
        />

        {audioWarning ? (
          <p className="text-[11px] font-bold text-muted-foreground" role="status">
            {audioWarning}
          </p>
        ) : null}

        {delta ? (
          <p className="text-sm font-bold" role="status">
            {delta.text}{' '}
            <span className="text-[11px] font-bold text-muted-foreground">
              (tín hiệu, không phải điểm)
            </span>
          </p>
        ) : null}

        <Button
          aria-label={abaLabel(abaStage)}
          className="w-full text-[11px] font-black tracking-[0.1em] uppercase"
          disabled={!canPlayAba}
          onClick={onPlayAba}
          type="button"
          variant="outline"
        >
          <Headphones aria-hidden="true" />
          {abaLabel(abaStage)}
        </Button>

        {abaError ? (
          <p className="text-[11px] font-bold text-destructive" role="alert">
            {abaError}
          </p>
        ) : null}

        {cue ? (
          <p className="text-[11px] font-bold text-muted-foreground">
            {cueHint(cue)}
          </p>
        ) : null}

        {reviewed && rating === null ? (
          <p className="text-[11px] font-bold text-muted-foreground" role="status">
            Đã nghe cặp — chọn Đạt hoặc Chưa ở thanh dưới.
          </p>
        ) : null}

        {take2Eligible ? (
          <Button
            className="w-full text-[11px] font-black tracking-[0.1em] uppercase"
            disabled={!canTake2}
            onClick={onTake2}
            type="button"
            variant="secondary"
          >
            <RotateCcw aria-hidden="true" />
            Ghi thêm bản 2
          </Button>
        ) : null}

        {rating === 'again' ? (
          <div className="space-y-1.5">
            <p className="text-[11px] font-black tracking-[0.12em] uppercase">
              Nghe lại điểm gì?
            </p>
            <ToggleGroup
              aria-label="Chọn điểm cần nghe lại"
              className="w-full"
              onValueChange={(next) => {
                setReasons(
                  next.filter(
                    (value): value is CueKind =>
                      value === 'ending' ||
                      value === 'stress' ||
                      value === 'linking',
                  ),
                );
              }}
              value={reasons}
              variant="outline"
            >
              {(Object.keys(CUE_TAG_LABELS) as CueKind[]).map((kind) => (
                <ToggleGroupItem
                  aria-label={`Lý do: ${CUE_TAG_LABELS[kind]}`}
                  className="h-7 flex-1 px-1 text-[11px] font-black"
                  key={kind}
                  value={kind}
                >
                  {CUE_TAG_LABELS[kind]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="text-[11px] font-bold text-muted-foreground">
              {retryFocusHint(reasons)}
            </p>
            <Button
              className="w-full text-[11px] font-black tracking-[0.1em] uppercase"
              onClick={onRetry}
              type="button"
            >
              <RotateCcw aria-hidden="true" />
              Luyện lại câu này
            </Button>
          </div>
        ) : null}

        {rating === 'good' ? (
          <div className="space-y-1.5">
            <Button
              className="w-full text-[11px] font-black tracking-[0.1em] uppercase"
              disabled={!nextAvailable}
              onClick={onNext}
              type="button"
            >
              <SkipForward aria-hidden="true" />
              Câu tiếp
            </Button>
            <p className="flex items-center gap-1 text-[11px] font-bold text-muted-foreground">
              <Check aria-hidden="true" className="size-3" />
              {nextAvailable
                ? 'Đạt — chuyển câu tiếp.'
                : 'Đạt — đã hết danh sách câu.'}
            </p>
          </div>
        ) : null}

        {drillPhase === 'recording' && takes.length === 0 ? (
          <p className="text-[11px] font-bold text-muted-foreground" role="status">
            Hết lượt nghe — bấm Ghi âm ở thanh dưới để nói.
          </p>
        ) : null}

        {drillPhase === 'take2' ? (
          <p className="text-[11px] font-bold text-muted-foreground" role="status">
            Lượt ghi thứ 2 — bấm Ghi âm ở thanh dưới.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
