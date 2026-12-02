import {
  MonitorPlay,
  PlugZap,
  RefreshCw,
  TriangleAlert,
  VideoOff,
} from 'lucide-react';

import { Button } from '@/components/ui/button';

import { EmptyStateCard } from './EmptyStateCard';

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

  return (
    <EmptyStateCard
      description={copy.description}
      detail={detail}
      icon={ICONS[kind]}
      title={copy.title}
    >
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
    </EmptyStateCard>
  );
}
