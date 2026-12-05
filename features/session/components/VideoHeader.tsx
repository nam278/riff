import { Captions, Headphones, MonitorPlay } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

import type { HeaderProgress } from '../header-progress';

type VideoHeaderProps = {
  title: string | null;
  channel: string | null;
  durationMs: number;
  thumbnailUrl: string | null;
  badge: string;
  /** Null in Xem, which has no practice strip. */
  progress: HeaderProgress | null;
  loading?: boolean;
};

/**
 * Compact 64×36 video header, not the demo's 16:9 hero. One truncated title
 * line keeps the riff list above the fold (ticket #8).
 */
export function VideoHeader({
  title,
  channel,
  durationMs,
  thumbnailUrl,
  badge,
  progress,
  loading = false,
}: VideoHeaderProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const percent =
    progress !== null && progress.total > 0
      ? Math.round((progress.value / progress.total) * 100)
      : 0;
  const ProgressIcon =
    progress?.icon === 'headphones' ? Headphones : Captions;

  useEffect(() => {
    setImageFailed(false);
  }, [thumbnailUrl]);

  return (
    <section className="comic-panel overflow-hidden p-2.5">
      <div className="flex items-start gap-2.5">
        <div className="relative h-9 w-16 shrink-0 overflow-hidden rounded-md border-2 border-foreground bg-accent">
          {loading ? (
            <Skeleton className="size-full rounded-none" />
          ) : thumbnailUrl && !imageFailed ? (
            <img
              alt=""
              className="size-full object-cover"
              onError={() => setImageFailed(true)}
              referrerPolicy="no-referrer"
              src={thumbnailUrl}
            />
          ) : (
            <span className="grid size-full place-items-center">
              <MonitorPlay aria-hidden="true" className="size-5" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          {loading ? (
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ) : (
            <>
              <h2 className="line-clamp-1 text-sm leading-tight font-black">
                {title ?? 'Video YouTube'}
              </h2>
              <p className="mt-0.5 truncate text-[11px] font-bold text-muted-foreground">
                {channel ?? 'Chưa có thông tin kênh'}
                {durationMs > 0 ? ` · ${formatTime(durationMs / 1000)}` : ''}
              </p>
            </>
          )}
        </div>

        {badge !== '—' ? (
          <Badge
            className="comic-shadow-sm shrink-0 border-2 border-foreground bg-secondary text-[11px] font-black"
            variant="secondary"
          >
            {badge}
          </Badge>
        ) : null}
      </div>

      {progress !== null ? (
        <div className="mt-2 flex items-center gap-2">
          <ProgressIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <Progress
            aria-label={progress.ariaLabel}
            className={cn(
              'min-w-0 flex-1 gap-0',
              '[&_[data-slot=progress-track]]:h-2.5 [&_[data-slot=progress-track]]:rounded-full',
              '[&_[data-slot=progress-track]]:border-2 [&_[data-slot=progress-track]]:border-foreground',
              '[&_[data-slot=progress-track]]:bg-muted',
              '[&_[data-slot=progress-indicator]]:bg-primary',
            )}
            max={100}
            value={percent}
          />
          <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums">
            {progress.label} {progress.value}/{progress.total}
          </span>
        </div>
      ) : null}
    </section>
  );
}
