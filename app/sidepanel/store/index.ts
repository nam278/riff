/**
 * Side-panel UI store (design spec §9, §11, §12.1).
 *
 * Zustand is glue only: it holds the video snapshot, transcript, loop settings,
 * manual A/B draft and the persisted `Progress`. Range math and copy maps stay
 * in `rules/`; every transition here is a plain function, so Vitest can
 * exercise it through `createRiffStore()` without React or Chrome. Chrome calls
 * stay in the hooks.
 *
 * Slices:
 *   video    — tab/video identity, playback snapshot, transcript status
 *   loop     — active riff, manual A/B draft, playback rate
 *   progress — `progress:<videoId>` data and its readiness
 *
 * The slices share one `create()` object so an action can read across them
 * (for example, transcript application reads the persisted progress).
 */

import { createRiffStore } from './create-store';

export * from '../rules';
export * from './create-store';
export * from './initial';
export * from './types';

/** Single app-wide store; tests use `createRiffStore()` for isolation. */
export const useRiffStore = createRiffStore();
