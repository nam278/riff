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
  normalizeRuntimeCaptionTracks,
  parseYouTubeUrl,
  type CaptionTrack,
} from '../lib/youtube';

const REQUEST_SOURCE = 'riff-content';
const RESPONSE_SOURCE = 'riff-main';
const REQUEST_TYPE = 'GET_PLAYER_DATA';
const RESPONSE_TYPE = 'PLAYER_DATA';

type PlayerMetadata = {
  title: string;
  channel: string;
  durationMs: number;
  thumbnailUrl: string;
};

type PlayabilityStatus = {
  status?: string;
  reason?: string;
};

type PlayerData = {
  videoId: string | null;
  metadata: PlayerMetadata;
  tracks: CaptionTrack[];
  playabilityStatus: PlayabilityStatus | null;
};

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
    thumbnail?: {
      thumbnails?: Array<{ url?: string; width?: number }>;
    };
  };
  captions?: {
    playerCaptionsTracklistRenderer?: CaptionTrackList;
  };
  playabilityStatus?: PlayabilityStatus;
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

  const request = readRequest(event.data);
  if (!request) {
    return;
  }

  const reply: Record<string, unknown> = {
    source: RESPONSE_SOURCE,
    type: RESPONSE_TYPE,
    ...readPlayerData(),
  };
  if (request.requestId) {
    reply.requestId = request.requestId;
  }

  // Only the YouTube origin receives the player data (caption tokens).
  window.postMessage(reply, window.location.origin);
}

function readRequest(
  value: unknown,
): { requestId: string | null } | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const data = value as {
    source?: unknown;
    type?: unknown;
    requestId?: unknown;
  };
  if (data.source !== REQUEST_SOURCE || data.type !== REQUEST_TYPE) {
    return null;
  }

  return {
    requestId: typeof data.requestId === 'string' ? data.requestId : null,
  };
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
    tracks: runtimeTracks.length > 0 ? runtimeTracks : pageTracks,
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
): { video_id?: string; title?: string; author?: string } | null {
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
