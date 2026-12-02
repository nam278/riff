import { Download, RefreshCw } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  translationSourceLabel,
  type RiffTranslationStatus,
  type TranslationSource,
} from '@/lib/translation';
import { cn } from '@/lib/utils';

type TranslationCardProps = {
  english: string;
  translation: string | null;
  status: RiffTranslationStatus;
  source: TranslationSource;
  progress: number | null;
  label: string;
  hint: string | null;
  action: 'download' | 'retry' | null;
  onSourceChange: (source: TranslationSource) => void;
  onRetry: () => void;
  onDownload: () => void;
};

const SOURCE_OPTIONS: Array<{ value: TranslationSource; label: string }> = [
  { value: 'auto', label: translationSourceLabel('auto') },
  { value: 'on-device', label: translationSourceLabel('on-device') },
  { value: 'youtube', label: translationSourceLabel('youtube') },
];

function isTranslationSource(value: unknown): value is TranslationSource {
  return value === 'auto' || value === 'on-device' || value === 'youtube';
}

/**
 * Fixed card under the video header: the active riff in English, its
 * Vietnamese translation and the source picker. The card only mounts when a
 * transcript riff is selected; manual A/B has no text to translate.
 */
export function TranslationCard({
  english,
  translation,
  status,
  source,
  progress,
  label,
  hint,
  action,
  onSourceChange,
  onRetry,
  onDownload,
}: TranslationCardProps) {
  const busy = status === 'checking' || status === 'downloading';
  const showSkeleton = busy && translation === null;

  return (
    <section aria-label="Câu đang luyện" className="comic-panel mt-2 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="shrink-0 text-[11px] font-black tracking-[0.12em] uppercase">
          Câu đang luyện
        </h2>
        <Select
          items={SOURCE_OPTIONS}
          onValueChange={(value) => {
            if (isTranslationSource(value)) {
              onSourceChange(value);
            }
          }}
          value={source}
        >
          <SelectTrigger
            aria-label="Nguồn dịch"
            className="h-6 min-w-0 gap-1 rounded-md border-2 border-foreground px-1.5 text-[11px] font-bold"
            size="sm"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SOURCE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
      ) : showSkeleton ? (
        <div aria-busy="true" className="mt-1.5 space-y-1.5">
          <Skeleton className="h-3.5 w-full rounded-sm" />
          <Skeleton className="h-3.5 w-3/4 rounded-sm" />
          {status === 'downloading' && progress !== null ? (
            <Progress
              aria-label="Tiến độ tải gói dịch"
              className={cn(
                'gap-1.5',
                '[&_[data-slot=progress-track]]:h-2.5 [&_[data-slot=progress-track]]:border-2 [&_[data-slot=progress-track]]:border-foreground',
                '[&_[data-slot=progress-track]]:bg-muted [&_[data-slot=progress-indicator]]:bg-primary',
              )}
              max={100}
              value={Math.round(progress * 100)}
            />
          ) : null}
        </div>
      ) : null}

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {label ? (
          <Badge
            className={cn(
              'comic-shadow-sm border-2 border-foreground text-[10px] font-black',
              status === 'error' ||
                status === 'unsupported' ||
                status === 'not-translatable'
                ? 'bg-destructive/15 text-destructive'
                : 'bg-secondary text-secondary-foreground',
            )}
            variant="secondary"
          >
            {label}
          </Badge>
        ) : null}

        {hint ? (
          <p className="min-w-0 flex-1 text-[11px] leading-snug font-bold text-muted-foreground">
            {hint}
          </p>
        ) : null}

        {action ? (
          <Button
            onClick={action === 'download' ? onDownload : onRetry}
            size="xs"
            type="button"
            variant="outline"
          >
            {action === 'download' ? (
              <Download aria-hidden="true" />
            ) : (
              <RefreshCw aria-hidden="true" />
            )}
            {action === 'download' ? 'Tải gói dịch' : 'Thử lại'}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
