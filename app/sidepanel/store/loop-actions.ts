/**
 * Riff selection, playback rate, loop events and manual A/B marks.
 */

import type { StoreApi } from 'zustand';

import type { LoopMark } from '@/lib/storage';
import {
  MIN_MANUAL_SPAN_MS,
  clampRate,
  setDraftPoint,
} from '../rules';
import type { RiffActions, RiffStore } from './types';

type Set = StoreApi<RiffStore>['setState'];
type Get = StoreApi<RiffStore>['getState'];

type LoopActions = Pick<
  RiffActions,
  | 'selectRiff'
  | 'setRate'
  | 'setLoopPhase'
  | 'setPermissionPageOpen'
  | 'applyLoopEvent'
  | 'setManualPoint'
  | 'nudgeManualPoint'
  | 'selectLoopMark'
  | 'addLoopMark'
  | 'removeLoopMark'
>;

export function createLoopActions(set: Set, get: Get): LoopActions {
  return {
    selectRiff(segmentId) {
      const state = get();
      if (!state.segments?.some((segment) => segment.id === segmentId)) {
        return;
      }
      set({
        activeSegmentId: segmentId,
        activeMarkId: null,
        rangeSource: 'segment',
        loopPhase: 'idle',
        progress: {
          ...state.progress,
          activeSegmentId: segmentId,
          lastOpenedAt: Date.now(),
        },
      });
    },

    setRate(rate) {
      const clamped = clampRate(rate);
      if (clamped === null) {
        return;
      }
      set({ rate: clamped });
    },

    setLoopPhase(phase) {
      set({ loopPhase: phase });
    },

    setPermissionPageOpen(open) {
      set({ permissionPageOpen: open });
    },

    applyLoopEvent(event) {
      switch (event.type) {
        case 'LOOP_PHASE':
          set({
            loopPhase: event.phase,
            loopDoneCount:
              get().loopDoneCount + (event.phase === 'done' ? 1 : 0),
            paused: event.phase !== 'playing' ? true : get().paused,
          });
          break;
        case 'LOOP_STOPPED':
          set({ loopPhase: 'idle' });
          break;
        case 'VIDEO_CHANGED':
          set({ loopPhase: 'idle' });
          break;
      }
    },

    setManualPoint(which, ms) {
      const state = get();
      set({
        manualDraft: setDraftPoint(state.manualDraft, which, ms, state.durationMs),
        rangeSource: 'manual',
        activeMarkId: null,
        loopPhase: 'idle',
      });
    },

    nudgeManualPoint(which, deltaMs) {
      const state = get();
      const current = which === 'a' ? state.manualDraft.aMs : state.manualDraft.bMs;
      if (current === null) {
        return;
      }
      state.setManualPoint(which, current + deltaMs);
    },

    selectLoopMark(markId) {
      const state = get();
      const mark = state.progress.loopMarks.find((candidate) => candidate.id === markId);
      if (!mark) {
        return;
      }
      set({
        manualDraft: { aMs: mark.startMs, bMs: mark.endMs },
        rangeSource: 'manual',
        activeMarkId: mark.id,
        loopPhase: 'idle',
      });
    },

    addLoopMark(mark) {
      if (mark.endMs - mark.startMs < MIN_MANUAL_SPAN_MS) {
        return;
      }
      const state = get();
      const existing = state.progress.loopMarks.find(
        (candidate) =>
          candidate.startMs === mark.startMs && candidate.endMs === mark.endMs,
      );
      const saved: LoopMark = existing
        ? { ...existing, label: mark.label ?? existing.label }
        : mark;
      const loopMarks = existing
        ? state.progress.loopMarks.map((candidate) =>
            candidate.id === existing.id ? saved : candidate,
          )
        : [...state.progress.loopMarks, saved];

      set({
        progress: {
          ...state.progress,
          loopMarks,
          lastOpenedAt: Date.now(),
        },
        manualDraft: { aMs: saved.startMs, bMs: saved.endMs },
        rangeSource: 'manual',
        activeMarkId: saved.id,
        loopPhase: 'idle',
      });
    },

    removeLoopMark(markId) {
      const state = get();
      set({
        progress: {
          ...state.progress,
          loopMarks: state.progress.loopMarks.filter((mark) => mark.id !== markId),
          lastOpenedAt: Date.now(),
        },
        activeMarkId: state.activeMarkId === markId ? null : state.activeMarkId,
      });
    },
  };
}
