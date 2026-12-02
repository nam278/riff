/**
 * MAIN-world ↔ isolated-world relay contract for YouTube player data
 * (design spec §4, §5, §6). Pure TypeScript: no `chrome.*`, no DOM access.
 *
 * The MAIN script reads page expandos the isolated world cannot see. It owns
 * the single normalization step (`normalizeRuntimeCaptionTracks` maps runtime
 * `url` → `baseUrl`); the isolated side only validates the wire shape here.
 * Caption URLs carry short-lived PoTokens, so neither side logs this payload.
 */

import type { CaptionTrack } from './youtube';

export const PLAYER_RELAY_REQUEST_SOURCE = 'riff-content';
export const PLAYER_RELAY_RESPONSE_SOURCE = 'riff-main';
export const PLAYER_RELAY_REQUEST_TYPE = 'GET_PLAYER_DATA';
export const PLAYER_RELAY_RESPONSE_TYPE = 'PLAYER_DATA';

export type PlayerMetadata = {
  title: string;
  channel: string;
  durationMs: number;
  thumbnailUrl: string;
};

export type PlayerPlayabilityStatus = {
  status?: string;
  reason?: string;
};

/** Normalized player payload relayed by the MAIN-world script. */
export type PlayerData = {
  videoId: string | null;
  /** Live state from `#movie_player.getVideoData().isLive` (finite DVR too). */
  isLive: boolean;
  metadata: PlayerMetadata;
  tracks: CaptionTrack[];
  playabilityStatus: PlayerPlayabilityStatus | null;
};

export type PlayerDataRequest = {
  source: typeof PLAYER_RELAY_REQUEST_SOURCE;
  type: typeof PLAYER_RELAY_REQUEST_TYPE;
  requestId: string;
};

export type PlayerDataReply = PlayerData & {
  source: typeof PLAYER_RELAY_RESPONSE_SOURCE;
  type: typeof PLAYER_RELAY_RESPONSE_TYPE;
  requestId?: string;
};

export function createPlayerDataRequest(requestId: string): PlayerDataRequest {
  return {
    source: PLAYER_RELAY_REQUEST_SOURCE,
    type: PLAYER_RELAY_REQUEST_TYPE,
    requestId,
  };
}

export function createPlayerDataReply(
  data: PlayerData,
  requestId: string | null,
): PlayerDataReply {
  const reply: PlayerDataReply = {
    source: PLAYER_RELAY_RESPONSE_SOURCE,
    type: PLAYER_RELAY_RESPONSE_TYPE,
    ...data,
  };
  if (requestId) {
    reply.requestId = requestId;
  }
  return reply;
}

export function readPlayerDataRequest(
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
  if (
    data.source !== PLAYER_RELAY_REQUEST_SOURCE ||
    data.type !== PLAYER_RELAY_REQUEST_TYPE
  ) {
    return null;
  }

  return {
    requestId: typeof data.requestId === 'string' ? data.requestId : null,
  };
}

/**
 * Validate the MAIN reply. Tracks are already normalized by the MAIN script,
 * so this only checks the wire shape and drops entries that are not usable
 * caption tracks instead of throwing on page-controlled data.
 */
export function readPlayerDataReply(value: unknown): PlayerData | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const data = value as Record<string, unknown>;
  if (
    data.source !== PLAYER_RELAY_RESPONSE_SOURCE ||
    data.type !== PLAYER_RELAY_RESPONSE_TYPE
  ) {
    return null;
  }

  const metadata = data.metadata;
  if (!metadata || typeof metadata !== 'object') {
    return null;
  }

  const rawMetadata = metadata as Record<string, unknown>;
  const rawPlayability = data.playabilityStatus;

  return {
    videoId: typeof data.videoId === 'string' ? data.videoId : null,
    isLive: data.isLive === true,
    metadata: {
      title: readString(rawMetadata.title),
      channel: readString(rawMetadata.channel),
      durationMs: readFiniteNumber(rawMetadata.durationMs),
      thumbnailUrl: readString(rawMetadata.thumbnailUrl),
    },
    tracks: readRelayTracks(data.tracks),
    playabilityStatus:
      rawPlayability && typeof rawPlayability === 'object'
        ? {
            status:
              readString((rawPlayability as Record<string, unknown>).status) ||
              undefined,
            reason:
              readString((rawPlayability as Record<string, unknown>).reason) ||
              undefined,
          }
        : null,
  };
}

function readRelayTracks(value: unknown): CaptionTrack[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const tracks: CaptionTrack[] = [];
  for (const entry of value) {
    if (!isCaptionTrack(entry)) {
      continue;
    }
    tracks.push(entry);
  }
  return tracks;
}

function isCaptionTrack(value: unknown): value is CaptionTrack {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const raw = value as Record<string, unknown>;
  return (
    typeof raw.baseUrl === 'string' &&
    raw.baseUrl.trim().length > 0 &&
    typeof raw.languageCode === 'string' &&
    raw.languageCode.trim().length > 0
  );
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function readFiniteNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
