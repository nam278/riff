/**
 * Pure helpers for reading the YouTube player's DOM layout (design spec §7.3).
 * The content script extracts numbers/strings from the page; these functions
 * decide, so selection and ad detection stay unit-testable without Chrome.
 *
 * Only `#movie_player video` and the documented `ad-showing` /
 * `ad-interrupting` state classes are special-cased. No layout class names.
 */

/** Documented exception to the "never bind to YouTube classes" rule (§7.3). */
export const AD_STATE_CLASSES = ['ad-showing', 'ad-interrupting'] as const;

export type VideoLayout = {
  width: number;
  height: number;
  /** Whether the rect intersects the viewport (not scrolled offscreen). */
  intersectsViewport: boolean;
  /** `getComputedStyle(video).display`. */
  display: string;
  /** `getComputedStyle(video).visibility`. */
  visibility: string;
};

export type VideoLayoutCandidate<T> = VideoLayout & { video: T };

/**
 * A video is usable only when it has a positive on-screen area and is not
 * `display: none` / `visibility: hidden`. Opacity and playback state are
 * deliberately ignored: the main player can be paused and still usable.
 */
export function isVisibleVideoLayout(layout: VideoLayout): boolean {
  return (
    layout.width > 0 &&
    layout.height > 0 &&
    layout.intersectsViewport &&
    layout.display !== 'none' &&
    layout.visibility !== 'hidden' &&
    layout.visibility !== 'collapse'
  );
}

/**
 * Fallback video selection: the largest visible `<video>` by viewport area.
 * Ties keep the first candidate (document order), so a stable choice wins.
 */
export function pickLargestVisibleVideo<T>(
  candidates: readonly VideoLayoutCandidate<T>[],
): VideoLayoutCandidate<T> | null {
  let best: VideoLayoutCandidate<T> | null = null;
  let bestArea = 0;

  for (const candidate of candidates) {
    if (!isVisibleVideoLayout(candidate)) {
      continue;
    }
    const area = candidate.width * candidate.height;
    if (!best || area > bestArea) {
      best = candidate;
      bestArea = area;
    }
  }

  return best;
}

/** True while the player carries an ad state class. */
export function hasAdStateClass(classes: Iterable<string>): boolean {
  const names = new Set(classes);
  return AD_STATE_CLASSES.some((name) => names.has(name));
}

/** YouTube reports live streams with `Infinity`; `NaN` means metadata is late. */
export function isLiveDuration(duration: number): boolean {
  return duration === Number.POSITIVE_INFINITY;
}

/**
 * Cached live flag relayed from `#movie_player.getVideoData().isLive`.
 * A positive value expires so a stream that ends in the same tab does not
 * leave the panel stuck on the live-unsupported state forever.
 */
export type PlayerLiveCache = {
  videoId: string | null;
  isLive: boolean;
  checkedAt: number;
};

export const PLAYER_LIVE_CACHE_TTL_MS = 5000;

export function canReusePlayerLiveCache(
  cache: PlayerLiveCache | null,
  videoId: string | null,
  now: number,
  ttlMs = PLAYER_LIVE_CACHE_TTL_MS,
): boolean {
  if (!cache || cache.videoId !== videoId) {
    return false;
  }
  return !cache.isLive || now - cache.checkedAt < ttlMs;
}
