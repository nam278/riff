import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Headphones,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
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
  /**
   * Per-video tolerance for words typed before/after the sentence because the
   * audio leaked into a neighbour. Editable only until the answer is exposed.
   */
  ignoreEdgeExtras: boolean;
  /** The original sentence; only rendered once the answer is checked/revealed. */
  sentence: string;
  /** Vietnamese translation of the exposed sentence, when available. */
  translation: string | null;
  /** True while the exposed sentence's translation is in flight. */
  translating: boolean;
  onPlay: () => void;
  onRateChange: (rate: DictationRate) => void;
  onIgnoreEdgeExtrasChange: (value: boolean) => void;
  onDraftChange: (draft: string) => void;
  onCheck: () => void;
  onReveal: () => void;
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
 * Nghe chép card (v1.10, issues #48–#52). The sentence and translation stay
 * hidden until the learner checks or reveals the answer. Checking shows the
 * original sentence with an inline per-word diff and accuracy; Xem đáp án shows
 * the same diff without counting it and locks checking until Thử lại. A
 * per-video toggle tolerates words typed past the sentence's edges before the
 * check; ignored edge extras render in a muted, non-error line. Only the answer
 * area carries lookup hooks once it is exposed.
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
  ignoreEdgeExtras,
  sentence,
  translation,
  translating,
  onPlay,
  onRateChange,
  onIgnoreEdgeExtrasChange,
  onDraftChange,
  onCheck,
  onReveal,
  onRetry,
  onPrevious,
  onNext,
  onSkip,
}: DictationCardProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const checkedEntry = entry?.status === 'checked' ? entry : null;
  const revealedEntry = entry?.status === 'revealed' ? entry : null;
  const answered = checkedEntry !== null || revealedEntry !== null;
  const result = checkedEntry?.result ?? revealedEntry?.result ?? null;
  const canCheck = !disabled && !answered && dictationWordCount(draft) > 0;

  // Entering another sentence (row click, Câu sau, Bỏ qua or restart) returns
  // the learner to the input without a click; Thử lại and the action buttons
  // focus explicitly. `disabled` is only read here so an ad ending cannot
  // steal focus from a dialog.
  useEffect(() => {
    if (disabled) {
      return;
    }
    textareaRef.current?.focus({ preventScroll: true });
  }, [currentIndex]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter') {
      return;
    }
    // An IME composition Enter confirms a candidate; it must never check or
    // replay mid-word. `keyCode` 229 covers browsers still reporting it.
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    // Ctrl/Cmd+Enter replays without leaving the input, answered or not.
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      onPlay();
      return;
    }
    if (answered) {
      // Enter after a check/reveal moves on when there is a next sentence.
      if (canNext) {
        event.preventDefault();
        onNext();
      }
      return;
    }
    // Enter checks; empty input stays a no-op and never marks the sentence.
    event.preventDefault();
    if (canCheck) {
      onCheck();
    }
  };

  const focusInput = () => {
    textareaRef.current?.focus({ preventScroll: true });
  };

  const handleCheck = () => {
    onCheck();
    // Keep Enter (advance) and Ctrl/Cmd+Enter (replay) working after a click.
    focusInput();
  };

  const handleReveal = () => {
    onReveal();
    focusInput();
  };

  const handleRetry = () => {
    onRetry();
    // The textarea becomes editable again; keep the learner typing immediately.
    focusInput();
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
          {checkedEntry !== null ? (
            <span className="rounded-sm border border-foreground bg-accent px-1 tracking-normal">
              Đã kiểm tra
            </span>
          ) : revealedEntry !== null ? (
            <span className="rounded-sm border border-foreground bg-secondary px-1 tracking-normal">
              Đã xem đáp án
            </span>
          ) : skipped ? (
            <span className="rounded-sm border border-foreground bg-secondary px-1 tracking-normal">
              Đã bỏ qua
            </span>
          ) : null}
          {answered ? null : (
            <span className="text-muted-foreground">Tự phát một lượt</span>
          )}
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
          readOnly={answered}
          ref={textareaRef}
          value={draft}
        />

        {answered ? null : (
          <div className="flex items-start justify-between gap-3 rounded-lg border border-dashed border-foreground/50 px-2 py-1.5">
            <div className="min-w-0">
              <p className="text-[11px] font-black tracking-[0.08em] uppercase">
                Bỏ qua từ thừa đầu/cuối
              </p>
              <p className="text-[11px] leading-snug font-bold text-muted-foreground">
                Cho âm thanh lọt sang câu bên cạnh — từ thừa ở hai đầu không bị
                tính sai.
              </p>
            </div>
            <Toggle
              aria-label={`Bỏ qua từ thừa đầu/cuối: ${
                ignoreEdgeExtras ? 'bật' : 'tắt'
              }. Bấm để ${ignoreEdgeExtras ? 'tắt' : 'bật'}`}
              className="h-6 shrink-0 rounded-md border-2 border-foreground px-2 text-[10px] font-black tracking-[0.08em] uppercase data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
              disabled={disabled}
              onPressedChange={onIgnoreEdgeExtrasChange}
              pressed={ignoreEdgeExtras}
              size="sm"
              type="button"
            >
              {ignoreEdgeExtras ? 'Bật' : 'Tắt'}
            </Toggle>
          </div>
        )}

        {answered ? (
          <div className="flex flex-col gap-2">
            {checkedEntry !== null ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-black">
                  Đúng {checkedEntry.result.correct}/
                  {checkedEntry.result.total} từ
                </span>
                {checkedEntry.result.near > 0 ? (
                  <span className="rounded-sm border border-foreground bg-secondary px-1 text-[11px] font-extrabold">
                    {checkedEntry.result.near} gần đúng
                  </span>
                ) : null}
                {checkedEntry.result.missing > 0 ? (
                  <span className="text-[11px] font-bold text-destructive">
                    {checkedEntry.result.missing} thiếu
                  </span>
                ) : null}
                {checkedEntry.result.wrong > 0 ? (
                  <span className="text-[11px] font-bold text-destructive">
                    {checkedEntry.result.wrong} sai
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="rounded-lg border-2 border-foreground bg-muted/40 p-2">
              {result === null ? (
                <p
                  className="text-base leading-relaxed font-bold"
                  data-lookup-scope=""
                  data-lookup-text=""
                >
                  {sentence}
                </p>
              ) : (
                <p
                  className="text-base leading-relaxed font-bold"
                  data-lookup-scope=""
                  data-lookup-text=""
                >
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
              )}

              {result !== null && result.extras.length > 0 ? (
                <p className="mt-1 text-[12px] leading-snug font-bold text-muted-foreground">
                  Bạn chép:{' '}
                  <span className="text-destructive line-through decoration-2">
                    {result.extras.join(' ')}
                  </span>
                </p>
              ) : null}

              {result !== null && result.ignoredExtras.length > 0 ? (
                <p className="mt-1 text-[12px] leading-snug font-bold text-muted-foreground">
                  Ngoài câu (bỏ qua):{' '}
                  <span className="italic">
                    {result.ignoredExtras.join(' ')}
                  </span>
                </p>
              ) : null}
            </div>

            {revealedEntry !== null ? (
              <p className="text-[11px] leading-snug font-bold text-muted-foreground">
                Đã xem đáp án — không tính điểm.
              </p>
            ) : null}

            {translation !== null ? (
              <p
                className="text-[13px] leading-snug font-bold text-muted-foreground select-none"
                lang="vi"
              >
                {translation}
              </p>
            ) : translating ? (
              <p
                className="text-[11px] font-bold text-muted-foreground italic select-none"
                lang="vi"
              >
                Đang dịch…
              </p>
            ) : null}

            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] leading-snug font-bold text-muted-foreground">
                {checkedEntry !== null
                  ? 'Gần đúng: sai một chữ, không tính là đúng.'
                  : 'Thử lại để chép lại câu này từ đầu.'}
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
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] leading-snug font-bold text-muted-foreground">
              {wordCount > 0
                ? `${wordCount} từ cần chép · Enter để kiểm tra`
                : 'Câu này chưa có từ để chép.'}
            </p>
            <div className="flex items-center gap-1.5">
              <Button
                disabled={disabled}
                onClick={handleReveal}
                size="sm"
                type="button"
                variant="outline"
              >
                <Eye aria-hidden="true" />
                Xem đáp án
              </Button>
              <Button
                disabled={!canCheck}
                onClick={handleCheck}
                size="sm"
                type="button"
              >
                <Check aria-hidden="true" />
                Kiểm tra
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

        {answered ? null : (
          <p className="text-[11px] leading-snug font-bold text-muted-foreground">
            Toàn bộ chữ và bản dịch đang được ẩn cho tới khi bạn kiểm tra hoặc
            xem đáp án. Ctrl/Cmd+Enter để nghe lại.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
