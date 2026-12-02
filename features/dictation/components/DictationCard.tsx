import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  RotateCcw,
  SkipForward,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  DICTATION_RATES,
  isDictationRate,
  type DictationRate,
} from '@/lib/dictation';
import { formatTime } from '@/lib/format';

type DictationCardProps = {
  currentIndex: number;
  total: number;
  startMs: number;
  endMs: number;
  rate: DictationRate;
  skipped: boolean;
  disabled: boolean;
  canPrevious: boolean;
  canNext: boolean;
  onPlay: () => void;
  onRateChange: (rate: DictationRate) => void;
  onPrevious: () => void;
  onNext: () => void;
  onSkip: () => void;
};

/**
 * Nghe chép listening card (v1.10, issue #48). It only shows the sentence
 * index/timestamp: the English text and translation stay hidden until the
 * learner checks or reveals the answer in #49/#50.
 */
export function DictationCard({
  currentIndex,
  total,
  startMs,
  endMs,
  rate,
  skipped,
  disabled,
  canPrevious,
  canNext,
  onPlay,
  onRateChange,
  onPrevious,
  onNext,
  onSkip,
}: DictationCardProps) {
  return (
    <Card
      aria-live="polite"
      className="comic-panel gap-3 border-2 border-foreground bg-card ring-0"
      size="sm"
    >
      <CardHeader className="gap-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[11px] font-black tracking-[0.12em] text-muted-foreground uppercase">
              Nghe chép
            </span>
            <CardTitle className="comic-title mt-0.5 text-2xl leading-none">
              Câu {currentIndex + 1}/{total}
            </CardTitle>
            <p className="mt-1 font-mono text-[11px] font-extrabold tracking-[0.1em] text-muted-foreground">
              {formatTime(startMs / 1000)}–{formatTime(endMs / 1000)}
            </p>
          </div>
          <span className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-foreground bg-secondary shadow-[3px_3px_0_0_var(--foreground)]">
            <Headphones aria-hidden="true" className="size-5" />
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold tracking-[0.1em] uppercase">
          {skipped ? (
            <span className="rounded-sm border border-foreground bg-secondary px-1 tracking-normal">
              Đã bỏ qua
            </span>
          ) : null}
          <span className="text-muted-foreground">Tự phát một lượt</span>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <ToggleGroup
            aria-label="Tốc độ nghe"
            className="comic-shadow-sm rounded-lg border-2 border-foreground bg-card p-0.5"
            onValueChange={(values) => {
              const next = Number(values[0]);
              if (isDictationRate(next)) {
                onRateChange(next);
              }
            }}
            value={[String(rate)]}
          >
            {DICTATION_RATES.map((value) => (
              <ToggleGroupItem
                className="h-7 px-2 text-[11px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
                key={value}
                value={String(value)}
              >
                {value}x
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button
            disabled={disabled}
            onClick={onPlay}
            size="sm"
            type="button"
            variant="outline"
          >
            <RotateCcw aria-hidden="true" />
            Phát lại
          </Button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <Button
            className="px-1 text-[11px] font-black"
            disabled={disabled || !canPrevious}
            onClick={onPrevious}
            size="sm"
            type="button"
            variant="outline"
          >
            <ChevronLeft aria-hidden="true" />
            Câu trước
          </Button>
          <Button
            className="px-1 text-[11px] font-black"
            disabled={disabled || !canNext}
            onClick={onNext}
            size="sm"
            type="button"
            variant="outline"
          >
            Câu sau
            <ChevronRight aria-hidden="true" />
          </Button>
          <Button
            className="px-1 text-[11px] font-black"
            disabled={disabled}
            onClick={onSkip}
            size="sm"
            type="button"
            variant="outline"
          >
            <SkipForward aria-hidden="true" />
            Bỏ qua
          </Button>
        </div>

        <p className="text-[11px] leading-snug font-bold text-muted-foreground">
          Toàn bộ chữ và bản dịch đang được ẩn cho tới khi bạn kiểm tra đáp án.
        </p>
      </CardContent>
    </Card>
  );
}
