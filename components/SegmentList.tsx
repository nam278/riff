import { Check, ChevronRight } from 'lucide-react';

import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export type RiffSegment = {
  id: string;
  start: number;
  end: number;
  text: string;
  repeats: number;
  done?: boolean;
};

type SegmentListProps = {
  segments: RiffSegment[];
  activeId: string;
  onSelect: (id: string) => void;
};

export function SegmentList({
  segments,
  activeId,
  onSelect,
}: SegmentListProps) {
  const doneCount = segments.filter((segment) => segment.done).length;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-end justify-between px-0.5">
        <h2 className="comic-title text-2xl leading-none">Riffs</h2>
        <p className="text-[0.6rem] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
          {doneCount} done · {segments.length} total
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        {segments.map((segment, index) => {
          const active = segment.id === activeId;

          return (
            <button
              aria-pressed={active}
              className={cn(
                'group relative flex w-full items-start gap-2.5 rounded-lg border-2 px-2.5 py-2 text-left transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                active
                  ? 'comic-shadow-sm border-foreground bg-secondary/70'
                  : 'border-transparent hover:border-foreground/25 hover:bg-muted/60',
              )}
              key={segment.id}
              onClick={() => onSelect(segment.id)}
              type="button"
            >
              <span
                className={cn(
                  'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 border-foreground text-[0.58rem] font-black',
                  active
                    ? 'bg-primary text-primary-foreground'
                    : segment.done
                      ? 'bg-secondary'
                      : 'bg-card',
                )}
              >
                {segment.done && !active ? (
                  <Check className="size-3.5" strokeWidth={3} />
                ) : (
                  index + 1
                )}
              </span>

              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[0.58rem] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
                  <span className="font-mono tabular-nums">
                    {formatTime(segment.start)}–{formatTime(segment.end)}
                  </span>
                  {active ? (
                    <span className="rounded-sm border border-foreground bg-primary px-1 text-primary-foreground">
                      now
                    </span>
                  ) : null}
                  <span className="ml-auto">×{segment.repeats}</span>
                </span>

                <span className="mt-0.5 block text-[0.82rem] leading-snug font-bold">
                  {segment.text}
                </span>
              </span>

              <ChevronRight
                className={cn(
                  'mt-1 size-3.5 shrink-0 text-muted-foreground transition-transform',
                  active && 'translate-x-0.5 text-foreground',
                )}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
