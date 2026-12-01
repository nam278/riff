export function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) {
    return '0:00';
  }

  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;

  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

/**
 * Millisecond formatting for loop ranges. The manual A/B nudge is 0.1s, so
 * `tenths` keeps one decimal; the shared components and the panel both use it.
 */
export function formatTimeMs(ms: number, tenths = false): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalTenths = Math.round(safe / 100);
  const minutes = Math.floor(totalTenths / 600);
  const seconds = Math.floor((totalTenths % 600) / 10);
  const decimal = totalTenths % 10;
  return `${minutes}:${pad2(seconds)}${tenths ? `.${decimal}` : ''}`;
}

export function formatGapMs(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}
