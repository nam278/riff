import { Slider } from '@/components/ui/slider';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { GapMode } from '@/lib/storage';
import { cn } from '@/lib/utils';

import { formatGapMs } from '@/entrypoints/sidepanel/time';

const REPEAT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

type LoopBarProps = {
  repeats: number;
  rate: number;
  gapMode: GapMode;
  gapMs: number;
  disabled?: boolean;
  className?: string;
  onRepeatsChange: (repeats: number) => void;
  onRateChange: (rate: number) => void;
  onRateCommit?: (rate: number) => void;
  onGapModeChange: (mode: GapMode) => void;
};

function firstSliderValue(value: number | readonly number[]): number | null {
  if (typeof value === 'number') {
    return value;
  }
  const first = value[0];
  return typeof first === 'number' ? first : null;
}

/** Loop settings: repeats (1–9), rate (0.5–2.0) and the gap preset. */
export function LoopBar({
  repeats,
  rate,
  gapMode,
  gapMs,
  disabled = false,
  className,
  onRepeatsChange,
  onRateChange,
  onRateCommit,
  onGapModeChange,
}: LoopBarProps) {
  return (
    <div className={cn('flex flex-col', className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-black tracking-[0.12em] uppercase">Lặp</span>
          <Select
            disabled={disabled}
            onValueChange={(value) => {
              const next = Number(value);
              if (Number.isInteger(next)) {
                onRepeatsChange(next);
              }
            }}
            value={String(repeats)}
          >
            <SelectTrigger
              aria-label="Số lần lặp"
              className="comic-shadow-sm h-8 w-[74px] border-2 border-foreground bg-card text-sm font-black"
              size="sm"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REPEAT_OPTIONS.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option} lượt
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-black tracking-[0.12em] uppercase">Tốc độ</span>
          <span className="rounded-md border-2 border-foreground bg-card px-1.5 py-0.5 font-mono text-[11px] font-bold">
            {rate.toFixed(2)}×
          </span>
        </div>
      </div>

      <Slider
        aria-label="Tốc độ phát"
        className="mt-2.5"
        disabled={disabled}
        max={2}
        min={0.5}
        onValueChange={(value) => {
          const next = firstSliderValue(value);
          if (next !== null) {
            onRateChange(next);
          }
        }}
        onValueCommitted={(value) => {
          const next = firstSliderValue(value);
          if (next !== null) {
            onRateCommit?.(next);
          }
        }}
        step={0.05}
        value={[rate]}
      />

      <div className="mt-2.5 flex items-center gap-2">
        <span className="shrink-0 text-[11px] font-black tracking-[0.12em] uppercase">Nghỉ</span>
        <ToggleGroup
          aria-label="Khoảng nghỉ giữa các lượt"
          className="min-w-0"
          disabled={disabled}
          onValueChange={(next) => {
            const mode = next[0];
            if (mode === 'short' || mode === 'normal' || mode === 'long') {
              onGapModeChange(mode);
            }
          }}
          value={[gapMode]}
          variant="outline"
        >
          <ToggleGroupItem className="h-7 px-2 text-[11px] font-black" value="short">
            Ngắn
          </ToggleGroupItem>
          <ToggleGroupItem className="h-7 px-2 text-[11px] font-black" value="normal">
            Vừa
          </ToggleGroupItem>
          <ToggleGroupItem className="h-7 px-2 text-[11px] font-black" value="long">
            Dài
          </ToggleGroupItem>
        </ToggleGroup>
        <span className="ml-auto shrink-0 font-mono text-[11px] font-bold text-muted-foreground">
          {formatGapMs(gapMs)}
        </span>
      </div>
    </div>
  );
}
