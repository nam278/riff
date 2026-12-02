import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';

type LoopBarProps = {
  rate: number;
  disabled?: boolean;
  className?: string;
  onRateChange: (rate: number) => void;
  onRateCommit?: (rate: number) => void;
};

function firstSliderValue(value: number | readonly number[]): number | null {
  if (typeof value === 'number') {
    return value;
  }
  const first = value[0];
  return typeof first === 'number' ? first : null;
}

/** Playback speed for the one-shot riff. */
export function LoopBar({
  rate,
  disabled = false,
  className,
  onRateChange,
  onRateCommit,
}: LoopBarProps) {
  return (
    <div className={cn('flex flex-col', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-black tracking-[0.12em] uppercase">
          Tốc độ
        </span>
        <span className="rounded-md border-2 border-foreground bg-card px-1.5 py-0.5 font-mono text-[11px] font-bold">
          {rate.toFixed(2)}×
        </span>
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
    </div>
  );
}
