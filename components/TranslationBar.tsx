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
import {
  translationSourceLabel,
  type RiffTranslationStatus,
  type TranslationSource,
} from '@/lib/translation';
import { cn } from '@/lib/utils';

type TranslationBarProps = {
  /** Optional: the settings dialog owns the source picker. */
  source?: TranslationSource;
  status: RiffTranslationStatus;
  label: string;
  hint: string | null;
  action: 'download' | 'retry' | null;
  progress: number | null;
  onSourceChange?: (source: TranslationSource) => void;
  onRetry: () => void;
  onDownload: () => void;
};

const SOURCE_OPTIONS: Array<{ value: TranslationSource; label: string }> = [
  { value: 'auto', label: translationSourceLabel('auto') },
  { value: 'on-device', label: translationSourceLabel('on-device') },
  { value: 'youtube', label: translationSourceLabel('youtube') },
  { value: 'ai', label: translationSourceLabel('ai') },
];

function isTranslationSource(value: unknown): value is TranslationSource {
  return (
    value === 'auto' ||
    value === 'on-device' ||
    value === 'youtube' ||
    value === 'ai'
  );
}

/**
 * Slim translation controls under the video header (issue #25). The riff list
 * already shows EN + VI per row, so this bar only holds the source picker and
 * the rare download/retry/error state; it never repeats the sentence.
 */
export function TranslationBar({
  source,
  status,
  label,
  hint,
  action,
  progress,
  onSourceChange,
  onRetry,
  onDownload,
}: TranslationBarProps) {
  const busy = status === 'checking' || status === 'downloading';
  const showLabel =
    label.length > 0 && (status !== 'ready' || source === 'auto');

  return (
    <section
      aria-label="Bản dịch"
      className="comic-panel mt-2 flex flex-wrap items-center gap-1.5 px-2 py-1.5"
    >
      <span className="shrink-0 text-[10px] font-black tracking-[0.12em] uppercase">
        Dịch
      </span>

      {source !== undefined && onSourceChange !== undefined ? (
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
      ) : null}

      {showLabel ? (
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

      {busy && status === 'downloading' && progress !== null ? (
        <Progress
          aria-label="Tiến độ tải gói dịch"
          className={cn(
            'h-2 w-16 shrink-0 gap-0',
            '[&_[data-slot=progress-track]]:h-2 [&_[data-slot=progress-track]]:border-2 [&_[data-slot=progress-track]]:border-foreground',
            '[&_[data-slot=progress-track]]:bg-muted [&_[data-slot=progress-indicator]]:bg-primary',
          )}
          max={100}
          value={Math.round(progress * 100)}
        />
      ) : null}

      {hint ? (
        <p className="min-w-0 flex-1 text-[10px] leading-snug font-bold text-muted-foreground">
          {hint}
        </p>
      ) : null}

      {action ? (
        <Button
          className="ml-auto"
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
    </section>
  );
}
