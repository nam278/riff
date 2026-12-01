import {
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { formatTime } from '@/lib/format';

type LoopBarProps = {
  start: number;
  end: number;
  repeats: number;
  speed: number;
  playing: boolean;
  onRepeatsChange: (repeats: number) => void;
  onSpeedChange: (speed: number) => void;
  onTogglePlay: () => void;
  onRestart: () => void;
};

export function LoopBar({
  start,
  end,
  repeats,
  speed,
  playing,
  onRepeatsChange,
  onSpeedChange,
  onTogglePlay,
  onRestart,
}: LoopBarProps) {
  return (
    <section className="comic-panel p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Repeat className="size-4" />
          <h2 className="comic-title text-xl leading-none">Loop</h2>
        </div>
        <span className="rounded-full border-2 border-foreground bg-accent px-2 py-0.5 text-[0.55rem] font-black tracking-[0.12em] uppercase">
          repeat-after
        </span>
      </div>

      <div className="mt-2.5 grid grid-cols-[1fr_1fr_auto] items-center gap-2">
        <div className="rounded-md border-2 border-foreground bg-secondary px-2 py-1">
          <p className="text-[0.52rem] font-black tracking-[0.14em] uppercase">
            A · start
          </p>
          <p className="font-mono text-sm font-bold tabular-nums">
            {formatTime(start)}
          </p>
        </div>

        <div className="rounded-md border-2 border-foreground bg-accent px-2 py-1">
          <p className="text-[0.52rem] font-black tracking-[0.14em] uppercase">
            B · end
          </p>
          <p className="font-mono text-sm font-bold tabular-nums">
            {formatTime(end)}
          </p>
        </div>

        <div className="flex items-center gap-1">
          <Button
            aria-label="Fewer repeats"
            className="size-6 shadow-[2px_2px_0_0_var(--foreground)]"
            disabled={repeats <= 1}
            onClick={() => onRepeatsChange(repeats - 1)}
            size="icon-xs"
            variant="outline"
          >
            <Minus />
          </Button>
          <span className="comic-title min-w-5 text-center text-xl leading-none">
            {repeats}
          </span>
          <Button
            aria-label="More repeats"
            className="size-6 shadow-[2px_2px_0_0_var(--foreground)]"
            disabled={repeats >= 9}
            onClick={() => onRepeatsChange(repeats + 1)}
            size="icon-xs"
            variant="outline"
          >
            <Plus />
          </Button>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between text-[0.58rem] font-black tracking-[0.14em] uppercase">
          <span>Speed</span>
          <span className="rounded-md border-2 border-foreground bg-card px-1.5 py-0.5 font-mono text-[0.62rem]">
            {speed.toFixed(2)}×
          </span>
        </div>
        <Slider
          aria-label="Playback speed"
          max={1.5}
          min={0.5}
          onValueChange={(next) => {
            const nextValue = Array.isArray(next) ? next[0] : next;
            if (typeof nextValue === 'number') {
              onSpeedChange(nextValue);
            }
          }}
          step={0.05}
          value={[speed]}
        />
      </div>

      <div className="mt-3 flex gap-2">
        <Button
          className="h-10 flex-1 text-[0.72rem] font-black tracking-[0.14em] uppercase"
          onClick={onTogglePlay}
        >
          {playing ? (
            <Pause className="size-4 fill-current" />
          ) : (
            <Play className="size-4 fill-current" />
          )}
          {playing ? 'Pause riff' : 'Play riff'}
        </Button>
        <Button
          aria-label="Restart loop"
          className="size-10"
          onClick={onRestart}
          size="icon-lg"
          variant="outline"
        >
          <RotateCcw className="size-4" />
        </Button>
      </div>
    </section>
  );
}
