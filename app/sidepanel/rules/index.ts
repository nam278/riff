/**
 * Pure side-panel presentation rules (design spec §7.1, §9, §12.1).
 *
 * No React, no zustand, no Chrome. The mutable snapshot lives in `store/`;
 * this module owns range math, playback requests, transcript load decisions,
 * progress derivation and the Vietnamese copy maps. The public surface stays
 * here so callers keep importing `@/app/sidepanel/rules`.
 */

export { retryFocusHint } from '@/lib/cues';
export { canStartTake2 } from '@/lib/drill';

export * from './copy';
export * from './manual-range';
export * from './panel-surface';
export * from './playback';
export * from './polling';
export * from './progress';
export * from './takes';
export * from './transcript';
export * from './types';
