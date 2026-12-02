import {
  MonitorPlay,
  PlugZap,
  RefreshCw,
  TriangleAlert,
  VideoOff,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export type EmptyStateKind =
  | 'no-youtube-tab'
  | 'no-video'
  | 'content-unavailable'
  | 'error';

type EmptyStateProps = {
  kind: EmptyStateKind;
  detail?: string | null;
  onRetry?: () => void;
};

const COPY: Record<EmptyStateKind, { title: string; description: string; retry: boolean }> = {
  'no-youtube-tab': {
    title: 'Mở một video YouTube',
    description:
      'Riff chỉ chạy trên tab youtube.com đang phát video. Mở video rồi quay lại panel này.',
    retry: true,
  },
  'no-video': {
    title: 'Trang này chưa có video',
    description:
      'Mở một video bất kỳ trên YouTube để bắt đầu. Panel sẽ tự tải phụ đề khi video sẵn sàng.',
    retry: true,
  },
  'content-unavailable': {
    title: 'Chưa kết nối được tab YouTube',
    description:
      'Extension vừa cài hoặc cập nhật? Tải lại tab YouTube một lần, sau đó bấm Thử lại.',
    retry: true,
  },
  error: {
    title: 'Không kết nối được YouTube',
    description: 'Không gửi được lệnh tới tab đang mở. Tải lại tab rồi thử lại.',
    retry: true,
  },
};

const ICONS = {
  'no-youtube-tab': MonitorPlay,
  'no-video': VideoOff,
  'content-unavailable': PlugZap,
  error: TriangleAlert,
} as const;

export function EmptyState({ kind, detail, onRetry }: EmptyStateProps) {
  const copy = COPY[kind];
  const Icon = ICONS[kind];

  return (
    <Card
      aria-live="polite"
      className="comic-panel gap-2 border-2 border-foreground bg-card ring-0"
      size="sm"
    >
      <CardHeader className="gap-1">
        <span className="grid size-11 place-items-center rounded-full border-2 border-foreground bg-secondary shadow-[3px_3px_0_0_var(--foreground)]">
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <CardTitle className="comic-title mt-1 text-2xl leading-none">{copy.title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm leading-snug text-muted-foreground">{copy.description}</p>
        {detail ? (
          <p className="mt-2 rounded-md border-2 border-dashed border-foreground/30 bg-muted/50 px-2 py-1.5 text-[11px] font-bold text-muted-foreground">
            {detail}
          </p>
        ) : null}

        {kind === 'no-youtube-tab' || kind === 'no-video' ? (
          <ol className="mt-3 space-y-1 text-sm font-bold">
            <li>1. Mở youtube.com và chọn một video tiếng Anh.</li>
            <li>2. Bấm icon Riff để mở panel này.</li>
            <li>3. Chọn một câu, nghe lặp, rồi nói lại.</li>
          </ol>
        ) : null}

        {copy.retry && onRetry ? (
          <Button
            className="mt-3 w-full text-[11px] font-black tracking-[0.12em] uppercase"
            onClick={onRetry}
            size="sm"
            variant="outline"
          >
            <RefreshCw aria-hidden="true" />
            Thử lại
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
