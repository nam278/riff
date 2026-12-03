/**
 * Active take selection for the drill review. The newest take is the default;
 * an explicit choice survives while that take exists and falls back otherwise.
 * Pure; no React, zustand or Chrome imports.
 */

import type { Take } from '@/lib/recorder';

export function pickActiveTake(
  takes: Take[],
  selectedId: number | null,
): Take | null {
  if (selectedId !== null) {
    const selected = takes.find((take) => take.id === selectedId);
    if (selected) {
      return selected;
    }
  }
  return takes.at(-1) ?? null;
}

/** Keep the id only while its take is still in the session. */
export function pruneTakeSelection(
  selectedId: number | null,
  takes: Take[],
): number | null {
  if (selectedId === null) {
    return null;
  }
  return takes.some((take) => take.id === selectedId) ? selectedId : null;
}
