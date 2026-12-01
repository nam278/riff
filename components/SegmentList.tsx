import { Check, ChevronRight, Repeat2 } from 'lucide-react';
import { memo } from 'react';

import type { Segment } from '@/lib/messages';
import { formatTime } from '@/lib/format';
import { riffRepeats, riffStatus } from '@/entrypoints/sidepanel/rules';
import type { Progress } from '@/lib/storage';
import { cn } from '@/lib/utils';

type SegmentListProps = {
  segments: Segment[];
  activeId: string | null;
  progress: Progress;
  repeatsFallback: number;
  onSelect: (id: string) => void;
};

const STATUS_LABEL = {
  new: 'Mới',
  again: 'Luyện lại',
  good: 'Đạt',
} as const;

const STATUS_CLASS = {
  new: 'border-foreground/25 bg-card text-muted-foreground',
  again: 'border-foreground bg-secondary text-secondary-foreground',
  good: 'border-foreground bg-accent text-accent-foreground',
} as const;

/** Scrollable riff list: click a riff to select and loop it immediately. */
export const SegmentList = memo(function SegmentList({
  segments,
  activeId,
  progress,
  repeatsFallback,
  onSelect,
}: SegmentListProps) {
  return (
    <section aria-labelledby="riff-list-title" className="flex flex-col gap-2">
      <div className="flex items-end justify-between px-0.5">
        <h2 className="comic-title text-2xl leading-none" id="riff-list-title">
          Riffs
        </h2>
        <p className="text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
          {segments.length} câu · target 4–8s
        </p>
      </div>

      <ul className="flex flex-col gap-1.5">
        {segments.map((segment, index) => {
          const active = segment.id === activeId;
          const status = riffStatus(progress, segment.id);
          const attempts = progress.riffState[segment.id]?.attempts ?? 0;
          const repeats = riffRepeats(progress, segment.id, repeatsFallback);

          return (
            <li key={segment.id}>
              <button
                aria-current={active ? 'true' : undefined}
                aria-label={`Riff ${index + 1}, ${formatTime(segment.startMs / 1000)} đến ${formatTime(
                  segment.endMs / 1000,
                )}: ${segment.text}`}
                aria-pressed={active}
                className={cn(
                  'group flex w-full items-start gap-2.5 rounded-lg border-2 px-2.5 py-2 text-left transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  active
                    ? 'comic-shadow-sm border-foreground bg-secondary/70'
                    : 'border-transparent hover:border-foreground/25 hover:bg-muted/60',
                )}
                onClick={() => onSelect(segment.id)}
                type="button"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 border-foreground text-[11px] font-black',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : status === 'good'
                        ? 'bg-accent'
                        : status === 'again'
                          ? 'bg-secondary'
                          : 'bg-card',
                  )}
                >
                  {status === 'good' && !active ? (
                    <Check className="size-3.5" strokeWidth={3} />
                  ) : (
                    index + 1
                  )}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold tracking-[0.1em] uppercase">
                    <span className="font-mono tabular-nums">
                      {formatTime(segment.startMs / 1000)}–{formatTime(segment.endMs / 1000)}
                    </span>
                    <span
                      className={cn(
                        'rounded-sm border px-1 text-[11px] tracking-normal',
                        STATUS_CLASS[status],
                      )}
                    >
                      {STATUS_LABEL[status]}
                    </span>
                    {attempts > 0 ? (
                      <span className="text-muted-foreground">{attempts} take</span>
                    ) : null}
                    <span className="ml-auto inline-flex items-center gap-0.5 text-muted-foreground">
                      <Repeat2 aria-hidden="true" className="size-3" />×{repeats}
                    </span>
                    {active ? (
                      <span className="rounded-sm border border-foreground bg-primary px-1 text-primary-foreground">
                        now
                      </span>
                    ) : null}
                  </span>

                  <span className="mt-1 block text-sm leading-snug font-bold">
                    {segment.text}
                  </span>
                </span>

                <ChevronRight
                  aria-hidden="true"
                  className={cn(
                    'mt-1 size-3.5 shrink-0 text-muted-foreground transition-transform',
                    active && 'translate-x-0.5 text-foreground',
                  )}
                />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
});
