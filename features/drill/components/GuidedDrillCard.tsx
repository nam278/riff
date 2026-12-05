import {
  AudioLines,
  Check,
  Mic,
  PanelRight,
  Play,
  RotateCcw,
  Scissors,
  ShieldAlert,
  SkipForward,
  SlidersHorizontal,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { LoopBar } from '@/features/drill/components/LoopBar';
import {
  CUE_TAG_LABELS,
  cueHint,
  retryFocusHint,
  type Cue,
  type CueKind,
} from '@/lib/cues';
import {
  canStartTake2,
  type DrillPhase,
  type DrillRating,
  type DrillTakeNumber,
} from '@/lib/drill';
import {
  GUIDED_STEPS,
  guidedContextLabel,
  guidedRangeSummary,
  guidedStatusLine,
  guidedStep,
  guidedStepIndex,
} from '@/lib/drill-steps';
import { formatTime } from '@/lib/format';
import type { LoopPhase } from '@/lib/loop';
import {
  compareTakeDuration,
  isRecorderActive,
  isRecorderCapturing,
  isRecorderPreparing,
  type AbaStage,
  type RecorderError,
  type RecorderStage,
  type Take,
} from '@/lib/recorder';
import { cn } from '@/lib/utils';

type RangeView = {
  startMs: number;
  endMs: number;
  source: 'segment' | 'manual';
};

type RecorderView = {
  stage: RecorderStage;
  elapsedMs: number;
  autoStopMs: number;
  error: RecorderError | null;
  micBlocked: boolean;
  audioWarning: string | null;
};

type PlaybackView = {
  stage: AbaStage;
  running: boolean;
  error: string | null;
};

export type GuidedDrillCardProps = {
  range: RangeView | null;
  activeIndex: number;
  total: number;
  sentenceText: string | null;
  sentenceTranslation: string | null;
  drillPhase: DrillPhase;
  takeNumber: DrillTakeNumber | null;
  reviewed: boolean;
  rating: DrillRating | null;
  loopPhase: LoopPhase;
  takes: Take[];
  activeTakeId: number | null;
  recorder: RecorderView;
  playback: PlaybackView;
  rate: number;
  controlsDisabled: boolean;
  /** Ad/live/no-video copy; a missing range has its own step copy. */
  disabledReason: string | null;
  manualDisabled: boolean;
  canRecord: boolean;
  ratingDisabled: boolean;
  nextAvailable: boolean;
  cue: Cue | null;
  onPlay: () => void;
  onStop: () => void;
  onRecord: () => void;
  onStopRecord: () => void;
  onSelectTake: (takeId: number) => void;
  onPlayTake: (take: Take) => void;
  onPlaySequence: () => void;
  onRate: (rating: DrillRating) => void;
  onRetry: () => void;
  onNext: () => void;
  onTake2: () => void;
  onOpenManual: () => void;
  onOpenMicSettings: () => void;
  /**
   * v1.24: present only inside the in-page iframe. The page's
   * Permissions-Policy can block the mic there, so the only fix is recording
   * in the Chrome side panel.
   */
  onRecordInSidePanel: (() => void) | null;
  onRateChange: (rate: number) => void;
  onRateCommit: (rate: number) => void;
};

const actionClass =
  'h-10 text-[11px] font-black tracking-[0.08em] uppercase';

/**
 * Sticky Luyện card (v1.18): one primary action per step, visible disabled
 * reasons, and separate playback for the sample, the learner's take and the
 * A/B/A sequence. Takes are session-only; nothing auto-plays after recording,
 * Đạt or Luyện lại.
 */
export function GuidedDrillCard({
  range,
  activeIndex,
  total,
  sentenceText,
  sentenceTranslation,
  drillPhase,
  takeNumber,
  reviewed,
  rating,
  loopPhase,
  takes,
  activeTakeId,
  recorder,
  playback,
  rate,
  controlsDisabled,
  disabledReason,
  manualDisabled,
  canRecord,
  ratingDisabled,
  nextAvailable,
  cue,
  onPlay,
  onStop,
  onRecord,
  onStopRecord,
  onSelectTake,
  onPlayTake,
  onPlaySequence,
  onRate,
  onRetry,
  onNext,
  onTake2,
  onOpenManual,
  onOpenMicSettings,
  onRecordInSidePanel,
  onRateChange,
  onRateCommit,
}: GuidedDrillCardProps) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [reasons, setReasons] = useState<CueKind[]>([]);
  const statusId = useId();
  const optionsId = useId();

  const hasRange = range !== null;
  const step = guidedStep({ hasRange, phase: drillPhase });
  const stepIndex = guidedStepIndex(step);
  const samplePlaying = loopPhase === 'playing' || loopPhase === 'gap';
  const capturing =
    isRecorderPreparing(recorder.stage) ||
    isRecorderCapturing(recorder.stage);
  const saving = recorder.stage === 'saving';
  const busy = isRecorderActive(recorder.stage);
  const activeTake = takes.find((take) => take.id === activeTakeId) ?? null;
  const activePlaying = playback.running || samplePlaying;
  const micPolicyBlocked = recorder.error === 'mic-policy-blocked';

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
      abaRunning: playback.running,
      drillPhase,
      reviewed,
      rating,
      take: takeNumber,
      takeCount: takes.length,
    });

  const status = guidedStatusLine({
    step,
    phase: drillPhase,
    rating,
    reviewed,
    takeCount: takes.length,
    nextAvailable,
    recorderStage: recorder.stage,
    recorderError: recorder.error,
    micBlocked: recorder.micBlocked,
    samplePlaying,
    playbackStage: playback.running ? playback.stage : 'idle',
    playbackError: playback.error,
    disabledReason: controlsDisabled ? disabledReason : null,
    manualDisabled,
  });
  const contextLabel = guidedContextLabel({
    hasRange,
    rangeSource: range?.source ?? null,
    activeIndex,
    total,
  });
  const rangeSummary = guidedRangeSummary(range);
  const delta =
    activeTake && range && range.endMs > range.startMs
      ? compareTakeDuration(activeTake.durationMs, range.endMs - range.startMs)
      : null;
  const statusTone =
    recorder.micBlocked ||
    recorder.error !== null ||
    playback.error !== null ||
    (controlsDisabled && disabledReason !== null) ||
    (step === 'error' && !recorder.micBlocked)
      ? 'text-destructive'
      : 'text-muted-foreground';

  useEffect(() => {
    if (rating !== 'again') {
      return;
    }
    setReasons(cue ? [cue.kind] : []);
  }, [rating, cue]);

  const stopLabel =
    recorder.stage === 'recording' ? 'Dừng thu' : 'Huỷ';
  // A Permissions-Policy block cannot be granted away inside the iframe, so
  // this card replaces the mic-settings path instead of looking fixable.
  const policyHandoff = micPolicyBlocked ? (
    <div className="rounded-lg border-2 border-foreground/60 bg-secondary/50 p-2">
      <p className="text-[11px] leading-snug font-bold">
        Trang YouTube chặn micro trong panel nhúng (Permissions-Policy).
      </p>
      {onRecordInSidePanel ? (
        <Button
          aria-label="Ghi trong side panel Chrome"
          className={cn(actionClass, 'mt-1.5 w-full')}
          onClick={onRecordInSidePanel}
          type="button"
        >
          <PanelRight aria-hidden="true" />
          Ghi trong side panel Chrome
        </Button>
      ) : null}
    </div>
  ) : null;
  const primaryRecordingAction = capturing ? (
    <Button
      aria-label={
        recorder.stage === 'recording'
          ? 'Dừng ghi âm bản nói'
          : 'Huỷ bản ghi đang chuẩn bị'
      }
      className={cn(actionClass, 'w-full')}
      onClick={onStopRecord}
      type="button"
      variant="destructive"
    >
      <Square aria-hidden="true" className="size-4 fill-current" />
      {stopLabel}
    </Button>
  ) : saving ? (
    <Button
      className={cn(actionClass, 'w-full')}
      disabled
      type="button"
      variant="secondary"
    >
      Đang lưu…
    </Button>
  ) : micPolicyBlocked ? (
    policyHandoff
  ) : recorder.micBlocked ? (
    <Button
      aria-label="Mở cài đặt micro của extension"
      className={cn(actionClass, 'w-full')}
      onClick={onOpenMicSettings}
      type="button"
      variant="secondary"
    >
      <ShieldAlert aria-hidden="true" />
      Mở cài đặt micro
    </Button>
  ) : (
    <div className="grid grid-cols-2 gap-1.5">
      <Button
        aria-label={
          hasRange
            ? 'Nói lại — bắt đầu ghi âm bản của bạn'
            : 'Nói lại — đặt A/B trước'
        }
        className={actionClass}
        disabled={!canRecord || samplePlaying}
        onClick={onRecord}
        type="button"
      >
        <Mic aria-hidden="true" />
        Nói lại
      </Button>
      <Button
        aria-label="Nghe lại mẫu"
        className={actionClass}
        disabled={controlsDisabled || !hasRange || busy}
        onClick={onPlay}
        type="button"
        variant="outline"
      >
        <Play aria-hidden="true" className="fill-current" />
        Nghe lại
      </Button>
    </div>
  );

  const compareActions =
    step === 'compare' ? (
      <>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            aria-label={
              reviewed
                ? 'Nghe bản của bạn'
                : 'Bản của bạn — nghe để mở khoá Đạt và Luyện lại'
            }
            className={actionClass}
            disabled={!activeTake || busy}
            onClick={() => {
              if (activeTake) {
                onPlayTake(activeTake);
              }
            }}
            type="button"
            variant={reviewed ? 'outline' : 'default'}
          >
            <Volume2 aria-hidden="true" />
            Bản của bạn
          </Button>
          <Button
            aria-label="Nghe mẫu"
            className={actionClass}
            disabled={busy || controlsDisabled || !hasRange}
            onClick={onPlay}
            type="button"
            variant="outline"
          >
            <Play aria-hidden="true" className="fill-current" />
            Nghe mẫu
          </Button>
          <Button
            aria-label="Nghe lần lượt mẫu, bản của bạn, rồi mẫu"
            className={cn(actionClass, 'col-span-2')}
            disabled={!activeTake || busy || controlsDisabled}
            onClick={onPlaySequence}
            type="button"
            variant="outline"
          >
            <AudioLines aria-hidden="true" />
            Nghe lần lượt
          </Button>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          <Button
            aria-describedby={statusId}
            aria-label={
              reviewed
                ? 'Đạt — chuyển sang câu tiếp'
                : 'Đạt — nghe bản của bạn trước khi chấm'
            }
            className={actionClass}
            disabled={ratingDisabled}
            onClick={() => onRate('good')}
            type="button"
          >
            <Check aria-hidden="true" />
            Đạt
          </Button>
          <Button
            aria-describedby={statusId}
            aria-label={
              reviewed
                ? 'Luyện lại — chấm lại câu này'
                : 'Luyện lại — nghe bản của bạn trước khi chấm'
            }
            className={actionClass}
            disabled={ratingDisabled}
            onClick={() => onRate('again')}
            type="button"
            variant="secondary"
          >
            <RotateCcw aria-hidden="true" />
            Luyện lại
          </Button>
        </div>
      </>
    ) : null;

  const ratedActions =
    step === 'rated' ? (
      rating === 'good' ? (
        <Button
          aria-describedby={statusId}
          aria-label={
            nextAvailable
              ? 'Câu tiếp — sang câu kế tiếp'
              : 'Câu tiếp — đã hết danh sách câu'
          }
          className={cn(actionClass, 'w-full')}
          disabled={!nextAvailable || controlsDisabled}
          onClick={onNext}
          type="button"
        >
          <SkipForward aria-hidden="true" />
          Câu tiếp
        </Button>
      ) : (
        <Button
          aria-label="Luyện lại câu này từ bước nghe mẫu"
          className={cn(actionClass, 'w-full')}
          onClick={onRetry}
          type="button"
        >
          <RotateCcw aria-hidden="true" />
          Luyện lại
        </Button>
      )
    ) : null;

  return (
    <section
      aria-label="Luyện câu này"
      className="shrink-0 border-t-2 border-foreground bg-card/95 px-3 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center gap-2">
        <Badge
          className="comic-shadow-sm border-2 border-foreground bg-secondary text-[10px] font-black"
          variant="secondary"
        >
          {contextLabel}
        </Badge>
        <span className="min-w-0 truncate font-mono text-[11px] font-bold tabular-nums text-muted-foreground">
          {rangeSummary ?? '—'}
        </span>
        <Button
          aria-controls={optionsId}
          aria-expanded={optionsOpen}
          aria-label={optionsOpen ? 'Đóng tuỳ chọn luyện' : 'Mở tuỳ chọn luyện'}
          className="ml-auto h-7 shrink-0 px-1.5 text-[10px] font-black tracking-[0.08em] uppercase"
          onClick={() => setOptionsOpen((open) => !open)}
          type="button"
          variant="ghost"
        >
          <SlidersHorizontal aria-hidden="true" />
          Tuỳ chọn
        </Button>
      </div>

      {sentenceText ? (
        <p className="mt-1 line-clamp-2 text-[13px] leading-snug font-bold">
          {sentenceText}
        </p>
      ) : null}
      {sentenceTranslation ? (
        <p className="line-clamp-1 text-[11px] leading-snug text-muted-foreground">
          {sentenceTranslation}
        </p>
      ) : null}

      <ol
        aria-label="Ba bước luyện"
        className="mt-1.5 grid grid-cols-3 gap-1"
      >
        {GUIDED_STEPS.map((item, index) => {
          const current = stepIndex === index;
          const done = stepIndex !== null && index < stepIndex;
          return (
            <li
              aria-current={current ? 'step' : undefined}
              className={cn(
                'truncate rounded-md border-2 px-1 py-0.5 text-center text-[10px] font-black tracking-[0.06em] uppercase',
                current
                  ? 'border-foreground bg-primary text-primary-foreground'
                  : done
                    ? 'border-foreground/60 bg-secondary/60 text-foreground'
                    : 'border-foreground/30 text-muted-foreground',
              )}
              key={item.key}
            >
              {index + 1}. {item.label}
            </li>
          );
        })}
      </ol>

      {takes.length > 0 ? (
        <div
          aria-label="Các bản ghi trong phiên"
          className="mt-1.5 grid grid-cols-2 gap-1.5"
        >
          {takes.map((take, index) => {
            const active = take.id === activeTakeId;
            return (
              <div
                className={cn(
                  'flex items-center gap-1 rounded-lg border-2 px-1.5 py-1',
                  active
                    ? 'border-foreground bg-secondary/60'
                    : 'border-foreground/40 bg-card',
                )}
                key={take.id}
              >
                <Button
                  aria-label={`Chọn bản ${index + 1}`}
                  aria-pressed={active}
                  className="h-auto min-w-0 flex-1 flex-col items-start justify-center gap-0 px-0 py-0 text-left whitespace-normal"
                  disabled={busy}
                  onClick={() => onSelectTake(take.id)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <span className="block text-[10px] leading-none font-black tracking-[0.12em] uppercase">
                    B{index + 1}
                  </span>
                  <span className="block font-mono text-[11px] font-bold tabular-nums">
                    {formatTime(take.durationMs / 1000)}
                  </span>
                </Button>
                <Button
                  aria-label={`Nghe bản ${index + 1}`}
                  disabled={busy || playback.running}
                  onClick={() => onPlayTake(take)}
                  size="icon-sm"
                  type="button"
                  variant={active ? 'secondary' : 'outline'}
                >
                  <Play aria-hidden="true" className="fill-current" />
                </Button>
              </div>
            );
          })}
        </div>
      ) : null}

      {delta && (step === 'compare' || step === 'rated') ? (
        <p className="mt-1.5 text-[10px] leading-snug font-bold">
          {delta.text}{' '}
          <span className="text-muted-foreground">
            (tín hiệu, không phải điểm)
          </span>
        </p>
      ) : null}

      {cue && (step === 'compare' || step === 'rated') ? (
        <p className="text-[10px] leading-snug font-bold text-muted-foreground">
          {cueHint(cue)}
        </p>
      ) : null}

      <div className="mt-2">
        {activePlaying ? (
          <Button
            aria-label="Dừng phát"
            className={cn(actionClass, 'w-full')}
            onClick={onStop}
            type="button"
            variant="destructive"
          >
            <Square aria-hidden="true" className="size-4 fill-current" />
            Dừng
          </Button>
        ) : step === 'choose-riff' ? (
          <Button
            aria-label="Đặt A/B thủ công để luyện"
            className={cn(actionClass, 'w-full')}
            disabled={controlsDisabled || manualDisabled}
            onClick={onOpenManual}
            type="button"
          >
            <Scissors aria-hidden="true" />
            Đặt A/B
          </Button>
        ) : step === 'listen' ? (
          <Button
            aria-label="Nghe mẫu một lượt"
            className={cn(actionClass, 'w-full')}
            disabled={controlsDisabled || !hasRange}
            onClick={onPlay}
            type="button"
          >
            <Play aria-hidden="true" className="fill-current" />
            Nghe mẫu
          </Button>
        ) : step === 'record' ? (
          primaryRecordingAction
        ) : step === 'compare' ? (
          compareActions
        ) : step === 'rated' ? (
          ratedActions
        ) : micPolicyBlocked ? (
          policyHandoff
        ) : recorder.micBlocked ? (
          <Button
            aria-label="Mở cài đặt micro của extension"
            className={cn(actionClass, 'w-full')}
            onClick={onOpenMicSettings}
            type="button"
            variant="secondary"
          >
            <ShieldAlert aria-hidden="true" />
            Mở cài đặt micro
          </Button>
        ) : (
          <Button
            aria-label="Thử lại bản ghi"
            className={cn(actionClass, 'w-full')}
            disabled={!canRecord}
            onClick={onRecord}
            type="button"
          >
            <Mic aria-hidden="true" />
            Thử lại
          </Button>
        )}
      </div>

      {recorder.stage === 'recording' || saving ? (
        <div className="mt-1.5 flex items-center gap-2">
          <Progress
            aria-label="Thời lượng bản ghi"
            className={cn(
              'min-w-0 flex-1 gap-0',
              '[&_[data-slot=progress-track]]:h-2 [&_[data-slot=progress-track]]:border-2',
              '[&_[data-slot=progress-track]]:border-foreground [&_[data-slot=progress-track]]:bg-card',
              '[&_[data-slot=progress-indicator]]:bg-primary',
            )}
            max={Math.max(1, recorder.autoStopMs)}
            value={Math.min(recorder.elapsedMs, recorder.autoStopMs)}
          />
          <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums">
            {formatTime(recorder.elapsedMs / 1000)} /{' '}
            {formatTime(recorder.autoStopMs / 1000)}
          </span>
        </div>
      ) : null}

      <p
        aria-live="polite"
        className={cn('mt-1.5 text-[11px] leading-snug font-bold', statusTone)}
        id={statusId}
        role="status"
      >
        {status}
      </p>

      {optionsOpen ? (
        <div
          className="mt-2 max-h-[45vh] space-y-2 overflow-y-auto border-t-2 border-dashed border-foreground/25 pt-2"
          id={optionsId}
        >
          <LoopBar
            disabled={controlsDisabled}
            onRateChange={onRateChange}
            onRateCommit={onRateCommit}
            rate={rate}
          />

          <div className="grid grid-cols-2 gap-1.5">
            <Button
              aria-label="Chỉnh A/B thủ công"
              aria-pressed={range?.source === 'manual'}
              className="h-8 text-[10px] font-black tracking-[0.08em] uppercase"
              disabled={manualDisabled || busy}
              onClick={onOpenManual}
              type="button"
              variant="outline"
            >
              <Scissors aria-hidden="true" />
              Chỉnh A/B
            </Button>
            {take2Eligible ? (
              <Button
                aria-label="Ghi thêm bản 2"
                className="h-8 text-[10px] font-black tracking-[0.08em] uppercase"
                disabled={!canTake2}
                onClick={onTake2}
                type="button"
                variant="secondary"
              >
                <RotateCcw aria-hidden="true" />
                Ghi thêm bản 2
              </Button>
            ) : null}
          </div>

          {rating === 'again' ? (
            <div className="space-y-1">
              <p className="text-[10px] font-black tracking-[0.12em] uppercase">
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
                    className="h-7 flex-1 px-1 text-[10px] font-black"
                    key={kind}
                    value={kind}
                  >
                    {CUE_TAG_LABELS[kind]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className="text-[10px] font-bold text-muted-foreground">
                {retryFocusHint(reasons)}
              </p>
            </div>
          ) : null}

          {recorder.audioWarning ? (
            <p className="text-[10px] font-bold text-muted-foreground">
              {recorder.audioWarning}
            </p>
          ) : null}

          {playback.error ? (
            <p className="text-[10px] font-bold text-destructive" role="alert">
              {playback.error}
            </p>
          ) : null}

          <p className="text-[10px] leading-snug font-bold text-muted-foreground">
            Bản của bạn chỉ nằm trên máy, trong phiên này; không gửi đi và mất
            khi đóng panel.
          </p>
        </div>
      ) : null}
    </section>
  );
}
