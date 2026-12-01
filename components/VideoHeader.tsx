import { Captions, Play } from 'lucide-react';

import { cn } from '@/lib/utils';

type VideoHeaderProps = {
  title: string;
  channel: string;
  badge: string;
  duration: string;
  thumbnailUrl: string;
  riffCount: number;
  practiced: number;
};

export function VideoHeader({
  title,
  channel,
  badge,
  duration,
  thumbnailUrl,
  riffCount,
  practiced,
}: VideoHeaderProps) {
  const progress = riffCount > 0 ? (practiced / riffCount) * 100 : 0;

  return (
    <section className="comic-panel overflow-hidden">
      <div className="relative aspect-video border-b-2 border-foreground bg-accent">
        <img
          alt=""
          className="absolute inset-0 size-full object-cover"
          referrerPolicy="no-referrer"
          src={thumbnailUrl}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />

        <span className="comic-shadow-sm absolute top-2 left-2 rounded-md border-2 border-foreground bg-secondary px-1.5 py-0.5 text-[0.58rem] font-black tracking-[0.14em] uppercase">
          {badge}
        </span>
        <span className="comic-shadow-sm absolute top-2 right-2 rounded-md border-2 border-foreground bg-card px-1.5 py-0.5 font-mono text-[0.62rem] font-bold">
          {duration}
        </span>

        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 grid place-items-center"
        >
          <span className="grid size-12 place-items-center rounded-full border-2 border-foreground bg-primary text-primary-foreground shadow-[3px_3px_0_0_var(--foreground)]">
            <Play className="size-5 fill-current" />
          </span>
        </span>

        <p className="absolute right-2 bottom-2 left-2 truncate text-[0.65rem] font-extrabold tracking-wide text-white">
          {channel}
        </p>
      </div>

      <div className="p-3">
        <div className="flex items-center gap-1.5 text-[0.6rem] font-extrabold tracking-[0.12em] uppercase">
          <Captions className="size-3.5" />
          <span>English captions</span>
          <span className="ml-auto text-muted-foreground">
            {practiced}/{riffCount} practiced
          </span>
        </div>

        <h2 className="mt-1.5 text-[1.05rem] leading-tight font-black">
          {title}
        </h2>

        <div
          aria-label={`${practiced} of ${riffCount} riffs practiced`}
          aria-valuemax={riffCount}
          aria-valuemin={0}
          aria-valuenow={practiced}
          className="mt-2.5 h-2.5 overflow-hidden rounded-full border-2 border-foreground bg-muted"
          role="progressbar"
        >
          <div
            className={cn('h-full bg-primary transition-[width] duration-300')}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </section>
  );
}
