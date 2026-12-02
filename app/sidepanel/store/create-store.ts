/**
 * Composes the three action slices into one zustand store. Tests call this
 * factory so every case starts from a fresh instance.
 */

import { create } from 'zustand';

import { createInitialRiffData } from './initial';
import { createLoopActions } from './loop-actions';
import { createProgressActions } from './progress-actions';
import type { RiffStore } from './types';
import { createVideoActions } from './video-actions';

export function createRiffStore() {
  return create<RiffStore>()((set, get) => ({
    ...createInitialRiffData(),
    ...createVideoActions(set, get),
    ...createLoopActions(set, get),
    ...createProgressActions(set, get),
  }));
}
