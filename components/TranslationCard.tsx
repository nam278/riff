import { Download, RefreshCw } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import {
  onDeviceStatusCopy,
  type OnDeviceTranslationStatus,
} from '@/lib/translation';
import { cn } from '@/lib/utils';

type TranslationCardProps = {
  english: string;
  translation: string | null;
  status: OnDeviceTranslationStatus;
  progress: number | null;
  onRetry: () => void;
  onDownload: () => void;
};

/**
 * Fixed card under the video header: the active riff in English and its
 * Vietnamese translation. The card only mounts when a transcript riff is
 * selected; manual A/B has no text to translate.
 */
export function TranslationCard({
  english,
  translation,
  status,
  progress,
  onRetry,
  onDownload,
}: TranslationCardProps) {
  const copy = onDeviceStatusCopy(status, progress);
  const busy = status === 'checking' || status === 'downloading';

  return (
    <section
      aria-label="Câu đang luyện"
      className="comic-panel mt-2 p-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-black tracking-[0.12em] uppercase">
          Câu đang luyện
        </h2>
        {copy.label ? (
          <Badge
            className={cn(
              'comic-shadow-sm border-2 border-foreground text-[10px] font-black',
              status === 'error' || status === 'unsupported'
                ? 'bg-destructive/15 text-destructive'
                : 'bg-secondary text-secondary-foreground',
            )}
            variant="secondary"
          >
            {copy.label}
          </Badge>
        ) : null}
      </div>

      <p className="mt-1.5 text-sm leading-snug font-bold" lang="en">
        {english}
      </p>

      {status === 'ready' && translation ? (
        <p
          className="mt-1 border-t-2 border-dashed border-foreground/20 pt-1 text-sm leading-snug text-muted-foreground"
          lang="vi"
        >
          {translation}
        </p>
      ) : busy ? (
        <div aria-busy="true" className="mt-1.5 space-y-1.5">
          <Skeleton className="h-3.5 w-full rounded-sm" />
          <Skeleton className="h-3.5 w-3/4 rounded-sm" />
          {status === 'downloading' ? (
            <Progress
              aria-label="Tiến độ tải gói dịch"
              className={cn(
                'gap-1.5',
                '[&_[data-slot=progress-track]]:h-2.5 [&_[data-slot=progress-track]]:border-2 [&_[data-slot=progress-track]]:border-foreground',
                '[&_[data-slot=progress-track]]:bg-muted [&_[data-slot=progress-indicator]]:bg-primary',
              )}
              max={100}
              value={Math.round((progress ?? 0) * 100)}
            />
          ) : null}
        </div>
      ) : null}

      {copy.hint ? (
        <p className="mt-1.5 text-[11px] leading-snug font-bold text-muted-foreground">
          {copy.hint}
        </p>
      ) : null}

      {copy.action ? (
        <div className="mt-2 flex justify-end">
          <Button
            onClick={copy.action === 'download' ? onDownload : onRetry}
            size="xs"
            type="button"
            variant="outline"
          >
            {copy.action === 'download' ? (
              <Download aria-hidden="true" />
            ) : (
              <RefreshCw aria-hidden="true" />
            )}
            {copy.action === 'download' ? 'Tải gói dịch' : 'Thử lại'}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
