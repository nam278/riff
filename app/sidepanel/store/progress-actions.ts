/**
 * Persisted progress actions: load readiness, active riff and rating counts.
 */

import type { StoreApi } from 'zustand';

import { nextRiffState } from '../rules';
import { pickActiveSegmentId } from './initial';
import type { RiffActions, RiffStore } from './types';

type Set = StoreApi<RiffStore>['setState'];
type Get = StoreApi<RiffStore>['getState'];

type ProgressActions = Pick<
  RiffActions,
  'setProgress' | 'progressFailed' | 'recordRiffStatus'
>;

export function createProgressActions(set: Set, get: Get): ProgressActions {
  return {
    setProgress(progress) {
      const state = get();
      const activeSegmentId = state.segments
        ? pickActiveSegmentId(state.segments, progress.activeSegmentId)
        : progress.activeSegmentId;
      set({
        progress: {
          ...progress,
          activeSegmentId,
          lastOpenedAt: Date.now(),
        },
        progressReady: true,
        activeSegmentId,
      });
    },

    progressFailed() {
      set({ progressReady: false });
    },

    /**
     * The rating UI calls this after the A/B/A review, once per Đạt/Chưa.
     */
    recordRiffStatus(segmentId, status) {
      const state = get();
      if (!segmentId) {
        return;
      }
      const next = nextRiffState(
        state.progress.riffState[segmentId],
        status,
        Date.now(),
      );
      set({
        progress: {
          ...state.progress,
          riffState: {
            ...state.progress.riffState,
            [segmentId]: next,
          },
          lastOpenedAt: Date.now(),
        },
      });
    },
  };
}
