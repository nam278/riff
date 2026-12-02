import { Database, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { formatTime } from '@/lib/format';
import { getRiffStorage, type VideoRecord } from '@/lib/storage';

type SavedVideo = {
  videoId: string;
  title: string;
  channel: string;
  durationMs: number;
};

function toSavedVideo(record: VideoRecord): SavedVideo {
  return {
    videoId: record.videoId,
    title: record.title,
    channel: record.channel,
    durationMs: record.durationMs,
  };
}

/**
 * Saved-video manager (design spec §9). Automatic LRU eviction handles quota
 * pressure, but the learner also needs an explicit delete control; this lists
 * the video cache and removes a chosen video plus its progress.
 */
export function SavedVideosDialog({
  onBeforeRemove,
}: {
  onBeforeRemove?: (videoId: string) => Promise<void> | void;
} = {}) {
  const [open, setOpen] = useState(false);
  const [videos, setVideos] = useState<SavedVideo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setVideos(null);
    setError(null);
    try {
      const storage = getRiffStorage();
      const index = await storage.getIndex();
      const records = await Promise.all(
        index.videoIds.map((videoId) => storage.getVideo(videoId)),
      );
      setVideos(
        records
          .filter((record): record is VideoRecord => record !== null)
          .map(toSavedVideo),
      );
    } catch {
      setError('Không đọc được bộ nhớ extension. Thử lại sau.');
    }
  }, []);

  useEffect(() => {
    if (open) {
      void load();
    }
  }, [load, open]);

  const remove = async (video: SavedVideo) => {
    setBusyId(video.videoId);
    try {
      await onBeforeRemove?.(video.videoId);
      await getRiffStorage().removeVideo(video.videoId);
      setVideos((current) =>
        current ? current.filter((item) => item.videoId !== video.videoId) : current,
      );
      toast.success('Đã xoá video khỏi bộ nhớ.');
    } catch {
      toast.error('Không xoá được video — thử lại.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger
        render={
          <Button
            aria-label="Video đã lưu"
            className="text-muted-foreground hover:text-foreground"
            size="icon-sm"
            type="button"
            variant="ghost"
          />
        }
      >
        <Database aria-hidden="true" />
      </DialogTrigger>
      <DialogContent className="max-h-[80dvh] min-w-0 overflow-hidden">
        <DialogHeader className="min-w-0">
          <DialogTitle className="comic-title text-2xl">Video đã lưu</DialogTitle>
          <DialogDescription className="pr-8 text-sm">
            Xoá video để giải phóng bộ nhớ. Tiến độ đã lưu và bản dịch AI đã
            cache của video đó cũng bị xoá; video đang mở có thể được lưu lại
            khi bạn tiếp tục luyện. Video cũ tự động bị đẩy ra khi bộ nhớ đầy.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <p className="text-sm font-bold text-destructive" role="alert">
            {error}
          </p>
        ) : videos === null ? (
          <p className="text-sm text-muted-foreground" role="status">
            Đang đọc bộ nhớ…
          </p>
        ) : videos.length === 0 ? (
          <p className="text-sm text-muted-foreground" role="status">
            Chưa lưu video nào. Video sẽ được lưu khi panel tải được phụ đề.
          </p>
        ) : (
          <ScrollArea className="max-h-[45dvh] min-w-0 pr-2">
            <ul className="min-w-0 space-y-2">
              {videos.map((video) => (
                <li
                  className="flex min-w-0 items-center gap-2 overflow-hidden rounded-lg border-2 border-foreground bg-card px-2.5 py-2"
                  key={video.videoId}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black">
                      {video.title || video.videoId}
                    </p>
                    <p className="truncate text-[11px] font-bold text-muted-foreground">
                      {video.channel || 'Không rõ kênh'}
                      {video.durationMs > 0
                        ? ` · ${formatTime(video.durationMs / 1000)}`
                        : ''}
                    </p>
                  </div>
                  <Button
                    aria-label={`Xoá ${video.title || video.videoId} khỏi bộ nhớ`}
                    disabled={busyId === video.videoId}
                    onClick={() => {
                      void remove(video);
                    }}
                    size="icon-sm"
                    type="button"
                    variant="destructive"
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}

        <p className="text-[11px] font-bold text-muted-foreground">
          Giới hạn 50 video hoặc 5MB; video ít dùng nhất bị xoá trước.
        </p>
      </DialogContent>
    </Dialog>
  );
}
