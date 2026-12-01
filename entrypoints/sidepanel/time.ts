/**
 * Panel-local time formatting. `lib/format` formats whole seconds; manual A/B
 * nudge is 0.1s, so this variant keeps one decimal.
 */

function pad(value: number): string {
  return value.toString().padStart(2, '0');
}

export function formatTimeMs(ms: number, tenths = false): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalTenths = Math.round(safe / 100);
  const minutes = Math.floor(totalTenths / 600);
  const seconds = Math.floor((totalTenths % 600) / 10);
  const decimal = totalTenths % 10;
  return `${minutes}:${pad(seconds)}${tenths ? `.${decimal}` : ''}`;
}

export function formatGapMs(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}
