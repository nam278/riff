/**
 * Manual A/B points and saved marks. Reads the live video clock before writing
 * a point so a 1s poll snapshot cannot make the mark drift.
 */

import { useCallback, useMemo } from 'react';
import { toast } from 'sonner';

import {
  isRouteError,
  isVideoState,
} from '@/app/sidepanel/guards';
import { sendRouteMessage } from '@/app/sidepanel/messaging';
import { persistProgressNow } from '@/app/sidepanel/progress';
import {
  freshPointMs,
  selectLoopRange,
  useRiffStore,
} from '@/app/sidepanel/store';

import type { RiffPlayback } from './use-riff-playback';

type PlaybackSlice = Pick<RiffPlayback, 'stopLoopIfNeeded' | 'playRiff'>;

export function useRiffMarks({ stopLoopIfNeeded, playRiff }: PlaybackSlice) {
  /**
   * A/B must use the video clock right now, not the 1s poll snapshot. The
   * response is only trusted for the same tab and video; a late reply after a
   * video change resolves to null and the caller keeps the old snapshot.
   */
  const readFreshPoint = useCallback(async (): Promise<number | null> => {
    const before = useRiffStore.getState();
    if (before.tabId === null || before.videoId === null) {
      return null;
    }

    const response = await sendRouteMessage({
      type: 'GET_VIDEO_STATE',
      tabId: before.tabId,
    });
    if (response === null || isRouteError(response) || !isVideoState(response)) {
      return null;
    }

    const current = useRiffStore.getState();
    if (current.tabId !== before.tabId || current.videoId !== before.videoId) {
      return null;
    }

    const point = freshPointMs(response, {
      tabId: before.tabId,
      videoId: before.videoId,
    });
    if (point === null) {
      return null;
    }

    current.applyVideoState(response);
    return point;
  }, []);

  const setPoint = useCallback(
    async (which: 'a' | 'b') => {
      await stopLoopIfNeeded();

      const before = useRiffStore.getState();
      const fresh = await readFreshPoint();
      const after = useRiffStore.getState();
      // Drop the write entirely when the identity changed while reading.
      if (after.tabId !== before.tabId || after.videoId !== before.videoId) {
        return;
      }

      if (fresh === null) {
        toast.warning(
          'Không lấy được thời điểm mới — dùng mốc cũ, có thể lệch vài giây.',
        );
      }
      useRiffStore.getState().setManualPoint(which, fresh ?? after.currentTimeMs);
    },
    [readFreshPoint, stopLoopIfNeeded],
  );

  const setPointA = useCallback(() => setPoint('a'), [setPoint]);
  const setPointB = useCallback(() => setPoint('b'), [setPoint]);

  const nudgePoint = useCallback(
    (which: 'a' | 'b', deltaMs: number) => {
      void stopLoopIfNeeded();
      useRiffStore.getState().nudgeManualPoint(which, deltaMs);
    },
    [stopLoopIfNeeded],
  );

  const saveMark = useCallback(async () => {
    await stopLoopIfNeeded();
    const state = useRiffStore.getState();
    const range = selectLoopRange(state);
    if (!range) {
      toast.error('Đặt đủ A và B trước khi lưu mốc.');
      return;
    }

    state.addLoopMark({
      id: `mark_${range.startMs}_${range.endMs}`,
      startMs: range.startMs,
      endMs: range.endMs,
    });
    await persistProgressNow();
    toast.success('Đã lưu mốc A/B.');
  }, [stopLoopIfNeeded]);

  const selectMark = useCallback(
    async (markId: string) => {
      await stopLoopIfNeeded();
      useRiffStore.getState().selectLoopMark(markId);
      await playRiff();
    },
    [playRiff, stopLoopIfNeeded],
  );

  const deleteMark = useCallback(async (markId: string) => {
    useRiffStore.getState().removeLoopMark(markId);
    await persistProgressNow();
    toast('Đã xoá mốc.');
  }, []);

  return useMemo(
    () => ({
      setPointA,
      setPointB,
      nudgePoint,
      saveMark,
      selectMark,
      deleteMark,
    }),
    [setPointA, setPointB, nudgePoint, saveMark, selectMark, deleteMark],
  );
}

export type RiffMarks = ReturnType<typeof useRiffMarks>;
