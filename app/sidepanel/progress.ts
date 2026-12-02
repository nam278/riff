/**
 * Chrome-storage boundary for the side panel (design spec §9).
 *
 * `lib/storage` is pure and injects the storage area; this module is the only
 * side-panel place that binds it to `chrome.storage.local`. The panel owns the
 * 500ms debounce and the `pagehide`/`visibilitychange` flush.
 */

import { toast } from 'sonner';

import { PARSER_VERSION } from '../../lib/youtube';
import {
  StorageQuotaError,
  getRiffStorage,
  type Progress,
  type VideoRecord,
} from '../../lib/storage';
import { useRiffStore } from './store';

let lastStorageToastAt = 0;

function isQuota(error: unknown): boolean {
  return error instanceof StorageQuotaError || /quota/i.test(String(error));
}

function notifyStorageError(error: unknown): void {
  const now = Date.now();
  if (now - lastStorageToastAt < 5000) {
    return;
  }
  lastStorageToastAt = now;

  if (isQuota(error)) {
    toast.error('Bộ nhớ extension đầy — chưa lưu được tiến độ. Hãy xoá bớt video đã lưu.');
    return;
  }
  console.warn('Riff storage error', error);
}

export type ProgressLoad =
  | { ok: true; progress: Progress | null }
  | { ok: false };

export async function loadProgress(videoId: string): Promise<ProgressLoad> {
  try {
    return { ok: true, progress: await getRiffStorage().getProgress(videoId) };
  } catch {
    return { ok: false };
  }
}

export async function loadCachedVideo(videoId: string): Promise<VideoRecord | null> {
  try {
    const storage = getRiffStorage();
    const record = await storage.getVideo(videoId);
    if (record && storage.isFresh(record, PARSER_VERSION)) {
      return record;
    }
    return null;
  } catch {
    // A missing cache is not a failure: fetch from the content script.
    return null;
  }
}

export async function saveVideoRecord(record: VideoRecord): Promise<void> {
  try {
    await getRiffStorage().putVideo(record);
  } catch (error) {
    notifyStorageError(error);
  }
}

/** Queue and flush the current `progress:<videoId>` snapshot. */
export async function persistProgressNow(): Promise<void> {
  const state = useRiffStore.getState();
  if (!state.progressReady || state.videoId === null) {
    return;
  }

  try {
    const storage = getRiffStorage();
    storage.enqueueProgress(state.videoId, state.progress);
    await storage.flush();
  } catch (error) {
    notifyStorageError(error);
  }
}
