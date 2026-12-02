import {
  Check,
  ChevronLeft,
  ChevronRight,
  Headphones,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  DICTATION_RATES,
  dictationWordCount,
  isDictationRate,
  type DictationEntry,
  type DictationRate,
  type DictationWordKind,
} from '@/lib/dictation';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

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
  draft: string;
  entry: DictationEntry | null;
  wordCount: number;
  onPlay: () => void;
  onRateChange: (rate: DictationRate) => void;
  onDraftChange: (draft: string) => void;
  onCheck: () => void;
  onRetry: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSkip: () => void;
};

const WORD_CLASS: Record<DictationWordKind, string> = {
  correct: 'text-foreground',
  near: 'rounded-sm bg-secondary px-0.5 text-secondary-foreground underline decoration-2 decoration-dotted underline-offset-4',
  missing:
    'text-destructive underline decoration-destructive/60 decoration-2 underline-offset-4',
  wrong: 'text-destructive',
};

/**
 * Nghe chép card (v1.10, issues #48/#49). The sentence and translation stay
 * hidden until the learner checks; checking shows the original sentence with
 * an inline per-word diff, accuracy, near-misses and extras. No reveal,
 * translation or lookup hooks yet (that is #50).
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
  draft,
  entry,
  wordCount,
  onPlay,
  onRateChange,
  onDraftChange,
  onCheck,
  onRetry,
  onPrevious,
  onNext,
  onSkip,
}: DictationCardProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const checkedEntry = entry?.status === 'checked' ? entry : null;
  const result = checkedEntry?.result ?? null;
  const canCheck = !disabled && dictationWordCount(draft) > 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter') {
      return;
    }
    // An IME composition Enter confirms a candidate; it must never check or
    // replay mid-word. `keyCode` 229 covers browsers still reporting it.
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    // Ctrl/Cmd+Enter replays without leaving the input.
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      onPlay();
      return;
    }
    if (checkedEntry !== null) {
      return;
    }
    // Enter checks; empty input stays a no-op and never marks the sentence.
    event.preventDefault();
    if (canCheck) {
      onCheck();
    }
  };

  const handleRetry = () => {
    onRetry();
    // The textarea becomes editable again; keep the learner typing immediately.
    textareaRef.current?.focus();
  };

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
          {checkedEntry ? (
            <span className="rounded-sm border border-foreground bg-accent px-1 tracking-normal">
              Đã kiểm tra
            </span>
          ) : skipped ? (
            <span className="rounded-sm border border-foreground bg-secondary px-1 tracking-normal">
              Đã bỏ qua
            </span>
          ) : null}
          {checkedEntry === null ? (
            <span className="text-muted-foreground">Tự phát một lượt</span>
          ) : null}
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

        <Textarea
          aria-label={`Chép câu ${currentIndex + 1}`}
          className="min-h-20 resize-none font-bold"
          disabled={disabled}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Gõ lại cả câu bạn nghe được…"
          readOnly={checkedEntry !== null}
          ref={textareaRef}
          value={draft}
        />

        {result === null ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] leading-snug font-bold text-muted-foreground">
              {wordCount > 0
                ? `${wordCount} từ cần chép · Enter để kiểm tra`
                : 'Câu này chưa có từ để chép.'}
            </p>
            <Button
              disabled={!canCheck}
              onClick={onCheck}
              size="sm"
              type="button"
            >
              <Check aria-hidden="true" />
              Kiểm tra
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="rounded-lg border-2 border-foreground bg-muted/40 p-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-black">
                  Đúng {result.correct}/{result.total} từ
                </span>
                {result.near > 0 ? (
                  <span className="rounded-sm border border-foreground bg-secondary px-1 text-[11px] font-extrabold">
                    {result.near} gần đúng
                  </span>
                ) : null}
                {result.missing > 0 ? (
                  <span className="text-[11px] font-bold text-destructive">
                    {result.missing} thiếu
                  </span>
                ) : null}
                {result.wrong > 0 ? (
                  <span className="text-[11px] font-bold text-destructive">
                    {result.wrong} sai
                  </span>
                ) : null}
              </div>

              <p className="mt-1.5 text-base leading-relaxed font-bold">
                {result.words.map((word, index) => (
                  // Separators carry the original spaces/punctuation/hyphens;
                  // concatenating them reproduces the sentence exactly.
                  <span key={`${index}-${word.display}`}>
                    {word.separator}
                    <span className={cn(WORD_CLASS[word.kind])}>
                      {word.display}
                    </span>
                  </span>
                ))}
              </p>

              {result.extras.length > 0 ? (
                <p className="mt-1 text-[12px] leading-snug font-bold text-muted-foreground">
                  Bạn chép:{' '}
                  <span className="text-destructive line-through decoration-2">
                    {result.extras.join(' ')}
                  </span>
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] leading-snug font-bold text-muted-foreground">
                Gần đúng: sai một chữ, không tính là đúng.
              </p>
              <Button
                disabled={disabled}
                onClick={handleRetry}
                size="sm"
                type="button"
                variant="outline"
              >
                <RotateCcw aria-hidden="true" />
                Thử lại
              </Button>
            </div>
          </div>
        )}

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

        {checkedEntry === null ? (
          <p className="text-[11px] leading-snug font-bold text-muted-foreground">
            Toàn bộ chữ và bản dịch đang được ẩn cho tới khi bạn kiểm tra đáp
            án. Ctrl/Cmd+Enter để nghe lại.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
