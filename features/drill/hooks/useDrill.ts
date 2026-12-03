/**
 * React binding for the pure drill reducer (`lib/drill.ts`).
 *
 * The reducer owns navigation; this hook only translates UI/store signals into
 * events. Loop completion comes from the store's `loopPhase`/`loopDoneCount`
 * pair, which the content script updates through `useRiffSession`.
 */

import { useCallback, useEffect, useMemo, useReducer } from 'react';

import {
  createDrillState,
  drillReduce,
  type DrillEvent,
  type DrillRating,
  type DrillState,
} from '../../../lib/drill';
import type { LoopPhase } from '../../../lib/loop';

export type DrillController = {
  state: DrillState;
  dispatch: (event: DrillEvent) => void;
  startRiff: (riffId: string) => void;
  /** Select a riff without starting its sample (retry/next stay silent). */
  selectRiff: (riffId: string) => void;
  takeHeard: () => void;
  takeSelected: () => void;
  take2: () => void;
  /** Recover a failed take without leaving the armed/reviewing phase. */
  rearm: () => void;
  rate: (rating: DrillRating) => void;
  next: (nextRiffId?: string) => void;
  cancel: () => void;
  videoChanged: () => void;
  micGranted: () => void;
};

export function useDrill(
  loopPhase: LoopPhase,
  loopDoneCount: number,
): DrillController {
  const [state, dispatch] = useReducer(drillReduce, undefined, createDrillState);

  useEffect(() => {
    if (loopPhase === 'done') {
      dispatch({ type: 'LOOP_DONE' });
    }
    // `loopDoneCount` makes a second completed loop re-run this effect even
    // while the store phase stays 'done'.
  }, [loopPhase, loopDoneCount]);

  const startRiff = useCallback((riffId: string) => {
    dispatch({ type: 'SELECT_RIFF', riffId });
    dispatch({ type: 'LISTENING_DONE' });
  }, []);

  const selectRiff = useCallback((riffId: string) => {
    dispatch({ type: 'SELECT_RIFF', riffId });
  }, []);

  const takeHeard = useCallback(() => {
    dispatch({ type: 'TAKE_HEARD' });
  }, []);

  const takeSelected = useCallback(() => {
    dispatch({ type: 'TAKE_SELECTED' });
  }, []);

  const take2 = useCallback(() => {
    dispatch({ type: 'TAKE_2' });
  }, []);

  /**
   * A take can fail after `RECORD_START` (empty recorder data, device error).
   * The pure machine only exposes a recoverable mic error, so re-arm through
   * it: DENIED -> error -> GRANTED returns to `resumePhase` with
   * `recordingStarted: false`, without leaving the riff.
   */
  const rearm = useCallback(() => {
    dispatch({ type: 'MIC_DENIED' });
    dispatch({ type: 'MIC_GRANTED' });
  }, []);

  const rate = useCallback((rating: DrillRating) => {
    dispatch({ type: 'RATE', rating });
  }, []);

  const next = useCallback((nextRiffId?: string) => {
    dispatch({ type: 'NEXT', nextRiffId });
  }, []);

  const cancel = useCallback(() => {
    dispatch({ type: 'CANCEL' });
  }, []);

  const videoChanged = useCallback(() => {
    dispatch({ type: 'VIDEO_CHANGED' });
  }, []);

  const micGranted = useCallback(() => {
    dispatch({ type: 'MIC_GRANTED' });
  }, []);

  return useMemo(
    () => ({
      state,
      dispatch,
      startRiff,
      selectRiff,
      takeHeard,
      takeSelected,
      take2,
      rearm,
      rate,
      next,
      cancel,
      videoChanged,
      micGranted,
    }),
    [
      state,
      startRiff,
      selectRiff,
      takeHeard,
      takeSelected,
      take2,
      rearm,
      rate,
      next,
      cancel,
      videoChanged,
      micGranted,
    ],
  );
}
