import { Headphones, Mic, Pause, Play, Square, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

type RecorderProps = {
  recording: boolean;
  elapsed: number;
  hasTake: boolean;
  onToggleRecord: () => void;
};

const WAVE_BARS = [8, 15, 22, 12, 26, 18, 10, 24, 14, 20, 9, 25, 16, 11, 21, 13];

export function Recorder({
  recording,
  elapsed,
  hasTake,
  onToggleRecord,
}: RecorderProps) {
  const [preview, setPreview] = useState<'original' | 'take' | null>(null);

  useEffect(() => {
    if (!hasTake) {
      setPreview(null);
    }
  }, [hasTake]);

  return (
    <section className="comic-panel p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[0.55rem] font-black tracking-[0.18em] text-muted-foreground uppercase">
            Your take
          </p>
          <h2 className="comic-title text-xl leading-none">Say it back</h2>
        </div>
        <span className="flex items-center gap-1 rounded-full border-2 border-foreground bg-muted px-2 py-0.5 text-[0.52rem] font-black tracking-[0.1em] uppercase">
          <Headphones className="size-3" />
          video pauses
        </span>
      </div>

      <div className="mt-2.5 flex items-center gap-3">
        <button
          aria-label={recording ? 'Stop recording' : 'Start recording'}
          aria-pressed={recording}
          className={cn(
            'grid size-14 shrink-0 place-items-center rounded-full border-2 border-foreground transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
            recording
              ? 'translate-x-[2px] translate-y-[2px] bg-destructive text-destructive-foreground'
              : 'bg-primary text-primary-foreground shadow-[4px_4px_0_0_var(--foreground)] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none',
          )}
          onClick={onToggleRecord}
          type="button"
        >
          {recording ? (
            <Square className="size-5 fill-current" />
          ) : (
            <Mic className="size-6" />
          )}
        </button>

        <div className="min-w-0">
          <p className="text-[0.55rem] font-black tracking-[0.14em] text-muted-foreground uppercase">
            {recording ? 'Recording…' : hasTake ? 'Take saved' : 'Ready'}
          </p>
          <p className="font-mono text-2xl leading-none font-black tabular-nums">
            {formatTime(elapsed)}
          </p>
        </div>

        <div
          aria-hidden="true"
          className="ml-auto hidden h-10 items-center gap-1 min-[360px]:flex"
        >
          {WAVE_BARS.map((height, index) => (
            <span
              className={cn(
                'w-1 rounded-full',
                recording
                  ? 'animate-pulse bg-primary'
                  : hasTake
                    ? 'bg-accent'
                    : 'bg-foreground/20',
              )}
              key={index}
              style={{
                animationDelay: `${index * 45}ms`,
                height: `${height}px`,
              }}
            />
          ))}
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <Button
          className="h-8 text-[0.62rem] font-black tracking-[0.1em] uppercase"
          onClick={() =>
            setPreview((current) =>
              current === 'original' ? null : 'original',
            )
          }
          size="sm"
          variant="outline"
        >
          {preview === 'original' ? (
            <Pause className="size-3.5" />
          ) : (
            <Volume2 className="size-3.5" />
          )}
          Original
        </Button>
        <Button
          className="h-8 text-[0.62rem] font-black tracking-[0.1em] uppercase"
          disabled={!hasTake}
          onClick={() =>
            setPreview((current) => (current === 'take' ? null : 'take'))
          }
          size="sm"
          variant="secondary"
        >
          {preview === 'take' ? (
            <Pause className="size-3.5" />
          ) : (
            <Play className="size-3.5" />
          )}
          Your take
        </Button>
      </div>
    </section>
  );
}
