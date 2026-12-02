import { Check, Play } from 'lucide-react';
import {
  memo,
  useEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';

import { Button } from '@/components/ui/button';
import { dictationRowLabel } from '@/lib/dictation';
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
  /**
   * Nghe chép: only sentence number, timestamp and status may render. No
   * English text, translation, riff progress or lookup hooks reach the DOM or
   * the accessible name.
   */
  concealed?: boolean;
  /** Concealed mode: sentence ids the learner skipped with Bỏ qua. */
  skippedIds?: ReadonlySet<string>;
  /** Concealed mode: sentence ids the learner already checked. */
  checkedIds?: ReadonlySet<string>;
  /** Concealed mode: sentence ids the learner revealed with Xem đáp án. */
  revealedIds?: ReadonlySet<string>;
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
  concealed = false,
  skippedIds,
  checkedIds,
  revealedIds,
}: SegmentListProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const clickTimerRef = useRef<number | null>(null);
  /** Pointer-down origin so a drag selection's release never seeks/plays. */
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const draggedRef = useRef(false);

  useEffect(
    () => () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
    },
    [],
  );

  const handleRowPointerDown = (event: PointerEvent<HTMLElement>) => {
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
    draggedRef.current = false;
  };

  const handleRowPointerUp = (event: PointerEvent<HTMLElement>) => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (start === null) {
      return;
    }
    draggedRef.current =
      Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 4;
  };

  const handleRowClick = (
    event: MouseEvent<HTMLElement>,
    segmentId: string,
  ) => {
    // If pointerup happened outside the row, compare the click with the
    // pointer-down origin before treating it as a plain click.
    const start = pointerStartRef.current;
    if (start !== null) {
      pointerStartRef.current = null;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 4) {
        draggedRef.current = false;
        return;
      }
    }
    // A drag selected text and only released on this row: don't seek/play.
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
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

  const handleRowKeyDown = (
    event: KeyboardEvent<HTMLDivElement>,
    segmentId: string,
  ) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }
    if ((event.target as Element).closest('button') !== null) {
      return;
    }
    event.preventDefault();
    onSelect(segmentId);
  };

  const playRow = (event: MouseEvent<HTMLButtonElement>, segmentId: string) => {
    event.stopPropagation();
    if (event.detail > 1) {
      return;
    }
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    // A text click may have queued the deferred row action; the explicit Play
    // button owns playback now, so the queued action must not fire again.
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    onSelect(segmentId);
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
    // Scroll only when the sentence changes, not on every clock poll. The
    // playing row is pinned to the middle of the viewport so the learner
    // always sees the current riff with the same amount of context above and
    // below; the smooth scroll keeps the list from jumping.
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
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const rowRect = row.getBoundingClientRect();
    const viewportRect = viewport.getBoundingClientRect();
    const rowCenterY = rowRect.top + rowRect.height / 2;
    const viewportCenterY = viewportRect.top + viewportRect.height / 2;
    const delta = rowCenterY - viewportCenterY;
    if (Math.abs(delta) < 2) {
      return;
    }
    viewport.scrollBy({ top: delta, behavior: 'smooth' });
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
      data-lookup-scope={concealed ? undefined : ''}
    >
      <div className="flex items-end justify-between px-0.5">
        <h2 className="comic-title text-2xl leading-none" id="riff-list-title">
          {concealed ? 'Hàng đợi' : 'Câu'}
        </h2>
        <p className="text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
          {concealed
            ? `${segments.length} câu · đã ẩn chữ`
            : `${segments.length} câu · đích 4–8 giây`}
        </p>
      </div>

      <ul className="flex flex-col gap-1.5" ref={listRef}>
        {segments.map((segment, index) => {
          const active = segment.id === (playingId ?? activeId);
          const status = concealed ? null : riffStatus(progress, segment.id);
          const attempts = concealed
            ? 0
            : (progress.riffState[segment.id]?.attempts ?? 0);
          const translation = concealed
            ? null
            : (translations?.get(segment.id) ?? null);
          const translating = concealed
            ? false
            : (pending?.has(segment.id) ?? false);
          const skipped = concealed && (skippedIds?.has(segment.id) ?? false);
          const checked = concealed && (checkedIds?.has(segment.id) ?? false);
          const revealed =
            concealed && (revealedIds?.has(segment.id) ?? false);

          return (
            <li data-segment-id={segment.id} key={segment.id}>
              <div
                aria-current={active ? 'true' : undefined}
                aria-label={
                  concealed
                    ? dictationRowLabel(
                        index,
                        segment,
                        skipped,
                        checked,
                        revealed,
                      )
                    : `Riff ${index + 1}, ${formatTime(segment.startMs / 1000)} đến ${formatTime(
                        segment.endMs / 1000,
                      )}: ${segment.text}${translation ? ` — ${translation}` : ''}`
                }
                aria-pressed={active}
                className={cn(
                  'group flex w-full cursor-pointer items-start gap-2.5 rounded-lg border-2 px-2.5 py-2 text-left transition-all outline-none select-text focus-visible:ring-3 focus-visible:ring-ring/50',
                  active
                    ? 'comic-shadow-sm border-foreground bg-secondary/70'
                    : 'border-transparent hover:border-foreground/25 hover:bg-muted/60',
                )}
                onClick={(event) => handleRowClick(event, segment.id)}
                onDoubleClick={handleRowDoubleClick}
                onKeyDown={(event) => handleRowKeyDown(event, segment.id)}
                onPointerDown={handleRowPointerDown}
                onPointerUp={handleRowPointerUp}
                role="button"
                tabIndex={0}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 border-foreground text-[11px] font-black select-none',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : checked
                        ? 'bg-accent'
                        : skipped
                          ? 'bg-secondary'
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
                    {concealed
                      ? checked
                        ? (
                            <span className="rounded-sm border border-foreground bg-accent px-1 text-[11px] tracking-normal">
                              Đã kiểm tra
                            </span>
                          )
                        : revealed
                          ? (
                              <span className="rounded-sm border border-foreground bg-secondary px-1 text-[11px] tracking-normal">
                                Đã xem
                              </span>
                            )
                          : skipped
                            ? (
                                <span className="rounded-sm border border-foreground bg-secondary px-1 text-[11px] tracking-normal">
                                  Bỏ qua
                                </span>
                              )
                            : null
                      : status !== null && status !== 'new'
                        ? (
                            <span
                              className={cn(
                                'rounded-sm border px-1 text-[11px] tracking-normal',
                                STATUS_CLASS[status],
                              )}
                            >
                              {STATUS_LABEL[status]}
                            </span>
                          )
                        : null}
                    {/* "Mới" is the default for every untouched riff; showing
                        it on each row is noise. The number circle already
                        carries that state, so only surface a tag once the
                        learner has rated the riff. */}
                    {attempts > 0 ? (
                      <span className="text-muted-foreground">{attempts} lần</span>
                    ) : null}
                    {active ? (
                      <span className="ml-auto rounded-sm border border-foreground bg-primary px-1 text-primary-foreground">
                        Hiện tại
                      </span>
                    ) : null}
                  </span>

                  {concealed ? null : (
                    <>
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
                    </>
                  )}
                </span>

                {concealed ? null : (
                  <Button
                    aria-label={`Phát riff ${index + 1}`}
                    className="mt-0.5 size-7 shrink-0 rounded-full border-2 border-foreground bg-card p-0 text-foreground select-none"
                    onClick={(event) => playRow(event, segment.id)}
                    size="icon-sm"
                    title="Phát câu này"
                    type="button"
                    variant="ghost"
                  >
                    <Play aria-hidden="true" className="size-3 fill-current" />
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
});
