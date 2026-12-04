/**
 * Drill, recorder and A/B/A orchestration. Owns the drill state machine wiring
 * and the transport actions that start, rate, retry or move a riff.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  hideStopAction,
  sampleStartAction,
  takeSelectionDecision,
  transitionPlayback,
} from '@/features/drill/drill-playback-policy';
import { useDrill } from '@/features/drill/hooks/useDrill';
import { useDrillPlayback } from '@/features/drill/hooks/useDrillPlayback';
import { useRecorder } from '@/features/drill/hooks/useRecorder';
import type { Take } from '@/lib/recorder';

import { canStartRecording, canStartTake2, pickActiveTake, pruneTakeSelection } from './rules';
import type { PanelState } from './use-panel-state';

export function usePanelDrill(state: PanelState) {
  const {
    controlsDisabled,
    modeCapabilities,
    nextRiffId,
    range,
    riffDurationMs,
    session,
    view,
  } = state;

  // Nghe chép never records: hide its one-pass LOOP_PHASE completions from the
  // drill machine so they cannot arm a recording phase.
  const drill = useDrill(
    modeCapabilities.dictation ? 'idle' : view.loopPhase,
    view.loopDoneCount,
  );
  const recorder = useRecorder({
    riffDurationMs,
    disabled: controlsDisabled || range === null,
    onDrillEvent: drill.dispatch,
    onRecordingAborted: drill.rearm,
    stopVideo: session.stopRiff,
  });

  // The newest take is active by default. An explicit chip selection survives
  // until that take is cleared; a newly recorded take becomes active again.
  const [selectedTakeId, setSelectedTakeId] = useState<number | null>(null);
  const activeTake = pickActiveTake(recorder.takes, selectedTakeId);
  const activeTakeRef = useRef<Take | null>(activeTake);
  const lastTakeCountRef = useRef(recorder.takes.length);
  useEffect(() => {
    activeTakeRef.current = activeTake;
  }, [activeTake]);
  useEffect(() => {
    const grew = recorder.takes.length > lastTakeCountRef.current;
    lastTakeCountRef.current = recorder.takes.length;
    setSelectedTakeId((current) =>
      grew ? null : pruneTakeSelection(current, recorder.takes),
    );
  }, [recorder.takes]);

  const aba = useDrillPlayback({
    range: range ? { startMs: range.startMs, endMs: range.endMs } : null,
    rate: view.rate,
    take: activeTake,
    onTakeHeard: (takeId) => {
      if (activeTakeRef.current?.id === takeId) {
        drill.takeHeard();
      }
    },
    stopLoop: session.stopLoopIfNeeded,
    stopRiff: session.stopRiff,
    playRangeOnce: session.playRangeOnce,
  });

  // Chrome can hide the side panel without unmounting it. Drill playback
  // (sample, take audio or A/B/A) must stop then; Xem keeps its continuous
  // video because the panel owns no drill playback there.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'hidden') {
        return;
      }
      if (
        hideStopAction({
          drill: modeCapabilities.drill,
          abaRunning: aba.running,
          loopPhase: view.loopPhase,
        }) === 'stop'
      ) {
        aba.cancel();
        void session.stopRiff();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    aba.cancel,
    aba.running,
    modeCapabilities.drill,
    session.stopRiff,
    view.loopPhase,
  ]);

  // `playRiff`/`selectRiff` only report `playing` after the PLAY_RIFF
  // round-trip. If the panel hides mid-request, the handler above saw `idle`
  // and let the one-pass sample start unseen; watch the phase transition so a
  // hidden panel always stops drill-owned playback.
  useEffect(() => {
    if (
      document.visibilityState === 'hidden' &&
      hideStopAction({
        drill: modeCapabilities.drill,
        abaRunning: aba.running,
        loopPhase: view.loopPhase,
      }) === 'stop'
    ) {
      aba.cancel();
      void session.stopRiff();
    }
  }, [
    aba.cancel,
    aba.running,
    modeCapabilities.drill,
    session.stopRiff,
    view.loopPhase,
  ]);

  const lastVideoIdRef = useRef(view.videoId);
  useEffect(() => {
    if (lastVideoIdRef.current === view.videoId) {
      return;
    }
    lastVideoIdRef.current = view.videoId;
    activeTakeRef.current = null;
    setSelectedTakeId(null);
    drill.videoChanged();
    aba.cancel();
    recorder.reset();
  }, [view.videoId, drill.videoChanged, aba.cancel, recorder.reset]);

  const canRecord = canStartRecording({
    controlsDisabled,
    hasRange: range !== null,
    recorderActive: recorder.active,
    abaRunning: aba.running,
    micBlocked: recorder.micBlocked,
    drillPhase: drill.state.phase,
    recordingStarted: drill.state.recordingStarted,
    resumePhase: drill.state.resumePhase,
  });

  const ratingDisabled =
    controlsDisabled ||
    range === null ||
    aba.running ||
    !(drill.state.phase === 'reviewing' && drill.state.reviewed);

  const clearTakes = useCallback(() => {
    activeTakeRef.current = null;
    setSelectedTakeId(null);
    recorder.clearTakes();
  }, [recorder.clearTakes]);

  const chooseRiff = useCallback(
    (segmentId: string, transition: 'select' | 'retry' | 'next') => {
      if (transitionPlayback(transition) === 'play') {
        void session.selectRiff(segmentId);
      } else {
        void session.focusRiff(segmentId);
      }
    },
    [session.focusRiff, session.selectRiff],
  );

  const handleSelectRiff = useCallback(
    (segmentId: string) => {
      if (recorder.active) {
        toast.info('Đang thu — dừng bản ghi trước khi đổi câu.');
        return;
      }
      aba.cancel();
      clearTakes();
      if (drill.state.phase === 'recording' || drill.state.phase === 'take2') {
        // SELECT_RIFF deliberately refuses while the recorder is armed; moving
        // to another riff means leaving that armed attempt.
        drill.cancel();
      }
      drill.startRiff(segmentId);
      chooseRiff(segmentId, 'select');
    },
    [
      aba.cancel,
      chooseRiff,
      clearTakes,
      drill.cancel,
      drill.startRiff,
      drill.state.phase,
      recorder.active,
    ],
  );

  const handlePlay = () => {
    if (recorder.active || aba.running) {
      return;
    }
    if (sampleStartAction(drill.state.phase) === 'reset' && range) {
      aba.cancel();
      clearTakes();
      drill.startRiff(range.id);
    }
    void session.playRiff();
  };

  const handleRecord = () => {
    if (recorder.canStop) {
      recorder.stop();
      return;
    }
    if (!canRecord) {
      return;
    }
    if (drill.state.phase === 'error' && !recorder.micBlocked) {
      // A hardware/temporary failure is retryable without a grant.
      drill.micGranted();
    }
    // A/B/A must not play into the take. Cancelling bumps its run id, pauses
    // the take `<audio>`, and stops the sequence before the closing original;
    // the mic path additionally stops the video before recording starts.
    aba.cancel();
    void recorder.start();
  };

  const handleSelectTake = useCallback(
    (takeId: number) => {
      if (recorder.active) {
        return;
      }
      const take = recorder.takes.find((item) => item.id === takeId);
      if (
        !take ||
        takeSelectionDecision(activeTakeRef.current?.id ?? null, takeId) ===
          'ignore'
      ) {
        return;
      }
      aba.cancel();
      activeTakeRef.current = take;
      setSelectedTakeId(takeId);
      drill.takeSelected();
    },
    [aba.cancel, drill.takeSelected, recorder.active, recorder.takes],
  );

  const handlePlayTake = useCallback(
    (take: Take) => {
      if (recorder.active) {
        return;
      }
      if (activeTakeRef.current?.id !== take.id) {
        activeTakeRef.current = take;
        setSelectedTakeId(take.id);
        drill.takeSelected();
      }
      void aba.playTake(take);
    },
    [aba.playTake, drill.takeSelected, recorder.active],
  );

  const handleTake2 = () => {
    if (
      !canStartTake2({
        recorderActive: recorder.active,
        abaRunning: aba.running,
        drillPhase: drill.state.phase,
        reviewed: drill.state.reviewed,
        rating: drill.state.rating,
        take: drill.state.take,
        takeCount: recorder.takes.length,
      })
    ) {
      return;
    }
    aba.cancel();
    drill.take2();
    void recorder.start();
  };

  const handleRate = (rating: 'good' | 'again') => {
    if (
      aba.running ||
      drill.state.phase !== 'reviewing' ||
      !drill.state.reviewed ||
      range === null
    ) {
      return;
    }
    drill.rate(rating);
    session.rateRiff(range.id, rating);
  };

  const handleRetry = () => {
    if (drill.state.phase !== 'rated' || range === null) {
      return;
    }
    aba.cancel();
    clearTakes();
    drill.selectRiff(range.id);
    if (view.rangeSource === 'segment' && view.activeSegmentId) {
      chooseRiff(view.activeSegmentId, 'retry');
    }
  };

  const handleNext = () => {
    if (drill.state.phase !== 'rated' || nextRiffId === null) {
      return;
    }
    aba.cancel();
    clearTakes();
    drill.next(nextRiffId);
    drill.selectRiff(nextRiffId);
    chooseRiff(nextRiffId, 'next');
  };

  const resetForRangeChange = (): boolean => {
    if (recorder.active) {
      toast.info('Đang thu — dừng bản ghi trước khi đổi mốc.');
      return false;
    }
    aba.cancel();
    clearTakes();
    drill.cancel();
    return true;
  };

  const handleSetPointA = () => {
    if (resetForRangeChange()) {
      void session.setPointA();
    }
  };
  const handleSetPointB = () => {
    if (resetForRangeChange()) {
      void session.setPointB();
    }
  };
  const handleNudgePoint = (which: 'a' | 'b', deltaMs: number) => {
    if (resetForRangeChange()) {
      session.nudgePoint(which, deltaMs);
    }
  };
  const handlePlayManual = () => {
    if (recorder.active) {
      return;
    }
    aba.cancel();
    clearTakes();
    if (range) {
      drill.startRiff(range.id);
    }
    void session.playManual();
  };
  const handleSaveMark = () => {
    if (resetForRangeChange()) {
      void session.saveMark();
    }
  };
  const handleSelectMark = (markId: string) => {
    if (resetForRangeChange()) {
      void session.selectMark(markId);
    }
  };

  return {
    drill,
    recorder,
    aba,
    activeTake,
    canRecord,
    ratingDisabled,
    handleSelectRiff,
    handleSelectTake,
    handlePlay,
    handlePlayTake,
    handleRecord,
    handleTake2,
    handleRate,
    handleRetry,
    handleNext,
    handleSetPointA,
    handleSetPointB,
    handleNudgePoint,
    handlePlayManual,
    handleSaveMark,
    handleSelectMark,
  };
}
