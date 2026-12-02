/**
 * MAIN-world content script: reads the YouTube player objects the isolated
 * content script cannot see (page JS expandos are not shared across worlds).
 *
 * Contract (design spec §4, §6; spike 2026-12-01):
 *   in : { source: 'riff-content', type: 'GET_PLAYER_DATA', requestId? }
 *   out: { source: 'riff-main', type: 'PLAYER_DATA', requestId?, ... }
 *
 * No `chrome.*`, no `eval`/`new Function`, and nothing here is logged: runtime
 * caption URLs contain short-lived `pot` tokens.
 */

import {
  createPlayerDataReply,
  readPlayerDataRequest,
  type PlayerData,
  type PlayerPlayabilityStatus,
} from '../lib/player-relay';
import {
  mergeTranslationFlags,
  normalizeRuntimeCaptionTracks,
  parseYouTubeUrl,
} from '../lib/youtube';

type CaptionTrackList = {
  captionTracks?: unknown[];
};

type MoviePlayer = HTMLElement & {
  getAudioTrack?: () => { captionTracks?: unknown[] } | null | undefined;
  getVideoData?: () =>
    | {
        video_id?: string;
        title?: string;
        author?: string;
        isLive?: boolean;
      }
    | null
    | undefined;
};

type InitialPlayerResponse = {
  videoDetails?: {
    videoId?: string;
    title?: string;
    author?: string;
    lengthSeconds?: string | number;
    isLive?: boolean;
    thumbnail?: {
      thumbnails?: Array<{ url?: string; width?: number }>;
    };
  };
  captions?: {
    playerCaptionsTracklistRenderer?: CaptionTrackList;
  };
  playabilityStatus?: PlayerPlayabilityStatus;
};

declare global {
  interface Window {
    ytInitialPlayerResponse?: InitialPlayerResponse;
  }
}

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    window.addEventListener('message', handleMessage);
  },
});

function handleMessage(event: MessageEvent): void {
  if (event.source !== window) {
    return;
  }

  const request = readPlayerDataRequest(event.data);
  if (!request) {
    return;
  }

  // Only the YouTube origin receives the player data (caption tokens).
  window.postMessage(
    createPlayerDataReply(readPlayerData(), request.requestId),
    window.location.origin,
  );
}

function readPlayerData(): PlayerData {
  const player = document.querySelector<MoviePlayer>('#movie_player');
  const initial = readInitialPlayerResponse();
  const audioTrack = readAudioTrack(player);
  const videoData = readVideoData(player);

  const videoId = firstString(
    videoData?.video_id,
    initial?.videoDetails?.videoId,
    parseYouTubeUrl(location.href)?.videoId,
  );
  const details = initial?.videoDetails;
  // `ytInitialPlayerResponse` survives SPA navigation and then describes the
  // previous video; only trust it when its videoId matches the live player.
  const initialMatches =
    Boolean(details) &&
    (!details?.videoId || !videoId || details.videoId === videoId);

  const runtimeTracks = normalizeRuntimeCaptionTracks(
    audioTrack?.captionTracks,
  );
  const pageTracks = initialMatches
    ? normalizeRuntimeCaptionTracks(
        initial?.captions?.playerCaptionsTracklistRenderer?.captionTracks,
      )
    : [];

  return {
    videoId,
    isLive: initialMatches
      ? videoData?.isLive === true || details?.isLive === true
      : videoData?.isLive === true,
    metadata: {
      title:
        firstString(
          initialMatches ? details?.title : undefined,
          videoData?.title,
        ) ?? stripYouTubeSuffix(document.title),
      channel:
        firstString(
          initialMatches ? details?.author : undefined,
          videoData?.author,
        ) ?? '',
      durationMs: initialMatches
        ? readDurationMs(details?.lengthSeconds)
        : 0,
      thumbnailUrl:
        (initialMatches
          ? readThumbnailUrl(details?.thumbnail?.thumbnails)
          : null) ??
        (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : ''),
    },
    tracks:
      runtimeTracks.length > 0
        ? mergeTranslationFlags(runtimeTracks, pageTracks)
        : pageTracks,
    playabilityStatus:
      initialMatches && initial?.playabilityStatus
        ? {
            status: firstString(initial.playabilityStatus.status) ?? undefined,
            reason: firstString(initial.playabilityStatus.reason) ?? undefined,
          }
        : null,
  };
}

function readInitialPlayerResponse(): InitialPlayerResponse | null {
  const value = window.ytInitialPlayerResponse;
  return value && typeof value === 'object' ? value : null;
}

function readAudioTrack(
  player: MoviePlayer | null,
): { captionTracks?: unknown[] } | null {
  if (!player?.getAudioTrack) {
    return null;
  }

  try {
    return player.getAudioTrack() ?? null;
  } catch {
    return null;
  }
}

function readVideoData(
  player: MoviePlayer | null,
): {
  video_id?: string;
  title?: string;
  author?: string;
  isLive?: boolean;
} | null {
  if (!player?.getVideoData) {
    return null;
  }

  try {
    return player.getVideoData() ?? null;
  } catch {
    return null;
  }
}

function firstString(...values: Array<string | undefined>): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }
  return null;
}

function readDurationMs(value: string | number | undefined): number {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return 0;
  }
  return Math.round(seconds * 1000);
}

function readThumbnailUrl(
  thumbnails: Array<{ url?: string; width?: number }> | undefined,
): string | null {
  if (!Array.isArray(thumbnails)) {
    return null;
  }

  let best: { url: string; width: number } | null = null;
  for (const thumbnail of thumbnails) {
    if (typeof thumbnail?.url !== 'string' || !thumbnail.url) {
      continue;
    }
    const width = Number.isFinite(thumbnail.width)
      ? Number(thumbnail.width)
      : 0;
    if (!best || width >= best.width) {
      best = { url: thumbnail.url, width };
    }
  }

  return best?.url ?? null;
}

function stripYouTubeSuffix(title: string): string {
  return title.replace(/\s*-\s*YouTube\s*$/i, '').trim();
}
