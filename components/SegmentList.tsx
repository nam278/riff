import { Check, ChevronRight } from 'lucide-react';
import { memo, useEffect, useRef, type MouseEvent } from 'react';

import { formatTime } from '@/lib/format';
import type { Segment } from '@/lib/messages';
import { riffStatus, type Progress } from '@/lib/storage';
import { cn } from '@/lib/utils';

type SegmentListProps = {
  segments: Segment[];
  activeId: string | null;
  /** Xem: the sentence under the video clock; falls back to `activeId`. */
  playingId?: string | null;
  /** Xem: keep the playing sentence in view without jumping every poll. */
  autoScroll?: boolean;
  /** Delay row actions so a double-click can select a word for lookup. */
  deferRowClick?: boolean;
  progress: Progress;
  onSelect: (id: string) => void;
  /** Vietnamese translations keyed by segment id. */
  translations?: ReadonlyMap<string, string>;
  /** Rows whose on-device translation is in flight. */
  pending?: ReadonlySet<string>;
  /** Reports the riff ids currently inside the scroll viewport. */
  onVisibleChange?: (ids: string[]) => void;
};

const STATUS_LABEL = {
  again: 'Luyện lại',
  good: 'Đạt',
} as const;

const STATUS_CLASS = {
  again: 'border-foreground bg-secondary text-secondary-foreground',
  good: 'border-foreground bg-accent text-accent-foreground',
} as const;

/** Scrollable riff list. Luyện selects and loops a riff; Xem seeks to it. */
export const SegmentList = memo(function SegmentList({
  segments,
  activeId,
  playingId,
  autoScroll = false,
  deferRowClick = false,
  progress,
  onSelect,
  translations,
  pending,
  onVisibleChange,
}: SegmentListProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const clickTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
    },
    [],
  );

  const handleRowClick = (
    event: MouseEvent<HTMLButtonElement>,
    segmentId: string,
  ) => {
    const selection = window.getSelection();
    if (
      selection !== null &&
      !selection.isCollapsed &&
      selection.toString().trim().length > 0
    ) {
      const anchorElement =
        selection.anchorNode instanceof Element
          ? selection.anchorNode
          : selection.anchorNode?.parentElement;
      const rowElement = event.currentTarget.closest('[data-segment-id]');
      // Releasing a drag over padding/timestamp/translation still belongs to
      // the row; a selection must never seek or play the riff.
      if (anchorElement?.closest('[data-segment-id]') === rowElement) {
        return;
      }
    }
    if (event.detail > 1) {
      return;
    }
    if (
      deferRowClick &&
      (event.target as Element | null)?.closest('[data-lookup-text]')
    ) {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
      clickTimerRef.current = window.setTimeout(() => {
        clickTimerRef.current = null;
        onSelect(segmentId);
      }, 220);
      return;
    }
    onSelect(segmentId);
  };

  const handleRowDoubleClick = () => {
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!autoScroll || !playingId) {
      return;
    }
    // Do not shift the list under an in-progress drag selection either.
    const selection = window.getSelection();
    if (selection !== null && !selection.isCollapsed) {
      return;
    }
    // Scroll only when the sentence changes, not on every 500ms state poll.
    // Keeping the active row around two-fifths of the viewport leaves the
    // previous and next lines readable instead of pinning it to an edge.
    const list = listRef.current;
    if (!list) {
      return;
    }
    const row = Array.from(
      list.querySelectorAll<HTMLElement>('[data-segment-id]'),
    ).find((node) => node.dataset.segmentId === playingId);
    if (!row) {
      return;
    }
    const viewport = list.closest<HTMLElement>(
      '[data-slot="scroll-area-viewport"]',
    );
    if (!viewport) {
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    const rowRect = row.getBoundingClientRect();
    const viewportRect = viewport.getBoundingClientRect();
    const padding = 8;
    const rowVisible =
      rowRect.top >= viewportRect.top + padding &&
      rowRect.bottom <= viewportRect.bottom - padding;
    if (rowVisible) {
      return;
    }
    const anchorY = viewportRect.top + viewportRect.height * 0.4;
    const rowCenterY = rowRect.top + rowRect.height / 2;
    viewport.scrollBy({ top: rowCenterY - anchorY, behavior: 'smooth' });
  }, [autoScroll, playingId, segments]);

  useEffect(() => {
    if (!onVisibleChange) {
      return;
    }
    const list = listRef.current;
    if (!list) {
      return;
    }
    const nodes = Array.from(
      list.querySelectorAll<HTMLElement>('[data-segment-id]'),
    );
    if (nodes.length === 0) {
      return;
    }

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        let changed = false;
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.segmentId;
          if (!id) {
            continue;
          }
          if (entry.isIntersecting) {
            if (!visible.has(id)) {
              visible.add(id);
              changed = true;
            }
          } else if (visible.delete(id)) {
            changed = true;
          }
        }
        if (changed) {
          onVisibleChange([...visible]);
        }
      },
      // Start a little below the fold so scrolling stays ahead of the queue.
      { rootMargin: '0px 0px 160px 0px' },
    );

    for (const node of nodes) {
      observer.observe(node);
    }
    return () => observer.disconnect();
  }, [segments, onVisibleChange]);

  return (
    <section
      aria-labelledby="riff-list-title"
      className="flex flex-col gap-2"
      data-lookup-scope=""
    >
      <div className="flex items-end justify-between px-0.5">
        <h2 className="comic-title text-2xl leading-none" id="riff-list-title">
          Câu
        </h2>
        <p className="text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
          {segments.length} câu · đích 4–8 giây
        </p>
      </div>

      <ul className="flex flex-col gap-1.5" ref={listRef}>
        {segments.map((segment, index) => {
          const active = segment.id === (playingId ?? activeId);
          const status = riffStatus(progress, segment.id);
          const attempts = progress.riffState[segment.id]?.attempts ?? 0;
          const translation = translations?.get(segment.id) ?? null;
          const translating = pending?.has(segment.id) ?? false;

          return (
            <li data-segment-id={segment.id} key={segment.id}>
              <button
                aria-current={active ? 'true' : undefined}
                aria-label={`Riff ${index + 1}, ${formatTime(segment.startMs / 1000)} đến ${formatTime(
                  segment.endMs / 1000,
                )}: ${segment.text}${translation ? ` — ${translation}` : ''}`}
                aria-pressed={active}
                className={cn(
                  'group flex w-full items-start gap-2.5 rounded-lg border-2 px-2.5 py-2 text-left transition-all outline-none select-text focus-visible:ring-3 focus-visible:ring-ring/50',
                  active
                    ? 'comic-shadow-sm border-foreground bg-secondary/70'
                    : 'border-transparent hover:border-foreground/25 hover:bg-muted/60',
                )}
                onClick={(event) => handleRowClick(event, segment.id)}
                onDoubleClick={handleRowDoubleClick}
                type="button"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 border-foreground text-[11px] font-black select-none',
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
                  <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold tracking-[0.1em] uppercase select-none">
                    <span className="font-mono tabular-nums">
                      {formatTime(segment.startMs / 1000)}–{formatTime(segment.endMs / 1000)}
                    </span>
                    {/* "Mới" is the default for every untouched riff; showing
                        it on each row is noise. The number circle already
                        carries that state, so only surface a tag once the
                        learner has rated the riff. */}
                    {status !== 'new' ? (
                      <span
                        className={cn(
                          'rounded-sm border px-1 text-[11px] tracking-normal',
                          STATUS_CLASS[status],
                        )}
                      >
                        {STATUS_LABEL[status]}
                      </span>
                    ) : null}
                    {attempts > 0 ? (
                      <span className="text-muted-foreground">{attempts} lần</span>
                    ) : null}
                    {active ? (
                      <span className="ml-auto rounded-sm border border-foreground bg-primary px-1 text-primary-foreground">
                        Hiện tại
                      </span>
                    ) : null}
                  </span>

                  <span
                    className="mt-1 block text-sm leading-snug font-bold select-text"
                    data-lookup-text=""
                  >
                    {segment.text}
                  </span>
                  {translation ? (
                    <span
                      className="mt-0.5 block text-[13px] leading-snug font-bold text-muted-foreground select-none"
                      lang="vi"
                    >
                      {translation}
                    </span>
                  ) : translating ? (
                    <span
                      className="mt-0.5 block text-[11px] font-bold text-muted-foreground italic select-none"
                      lang="vi"
                    >
                      Đang dịch…
                    </span>
                  ) : null}
                </span>

                <ChevronRight
                  aria-hidden="true"
                  className={cn(
                    'mt-1 size-3.5 shrink-0 text-muted-foreground transition-transform select-none',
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
