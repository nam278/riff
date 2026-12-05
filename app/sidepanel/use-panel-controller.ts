/**
 * Side-panel orchestration. Composes shared state, drill wiring and the
 * cross-feature actions that need both (mode switch, sentence click, header
 * copy). `App.tsx` only wires the provider and renders the view.
 */

import { useCallback } from 'react';
import { toast } from 'sonner';

import {
  PRACTICE_MODE_CAPABILITIES,
  type PracticeMode,
} from '@/lib/modes';
import { useMicPolicyHandoff } from './hooks/useMicPolicyHandoff';
import { transcriptFailureCopy } from './rules';
import { usePanelDrill } from './use-panel-drill';
import { usePanelState } from './use-panel-state';

export function usePanelController(options: { inPageFrame: boolean }) {
  const state = usePanelState();
  const drill = usePanelDrill(state, { inPageFrame: options.inPageFrame });
  const micHandoff = useMicPolicyHandoff({
    inPageFrame: options.inPageFrame,
  });

  const {
    btw,
    dictation,
    lookup,
    mode,
    modeCapabilities,
    modePreference,
    session,
    setManualOpen,
    translation,
    translationPreference,
    view,
  } = state;
  const { aba, drill: drillState, handleSelectRiff, recorder } = drill;

  const handleModeChange = (next: PracticeMode) => {
    if (next === mode) {
      return;
    }
    const nextCapabilities = PRACTICE_MODE_CAPABILITIES[next];
    const leavingDictation =
      modeCapabilities.dictation && !nextCapabilities.dictation;
    if (leavingDictation) {
      // Invalidate queued/in-flight one-pass playback, then stop whatever the
      // dictation pass already sent to the player. The hook cannot do the
      // STOP itself once the mode is gone.
      dictation.cancel();
      void session.stopRiff();
    }
    // A mode switch is a context change: drop any armed/recording take, stop
    // A/B/A audio and reset the drill, but never seek the video.
    aba.cancel();
    recorder.reset();
    drillState.cancel();
    lookup.closeAll();
    btw.setOpen(false);
    setManualOpen(false);
    modePreference.setMode(next);

    if (nextCapabilities.dictation) {
      // The dictation hook owns the STOP-then-PLAY handshake (it also cancels
      // a pending Luyện ad resume), so only stop when it has nothing to play.
      if (!view.segments || view.segments.length === 0) {
        void session.stopRiff();
      }
    } else if (nextCapabilities.continuousPlayback) {
      if (!leavingDictation) {
        // Luyện → Xem: stop its loop if one is running.
        void session.stopLoopIfNeeded();
      }
      // Xem should feel like YouTube, not inherit the riff practice speed.
      session.setVideoRate(1);
    } else {
      if (!leavingDictation) {
        // Luyện owns the video while the learner works.
        void session.stopRiff();
      } else {
        // Restore the saved Luyện rate that Nghe chép never touched.
        session.setVideoRate(view.rate);
      }
    }
  };

  const handleSegmentSelect = useCallback(
    (segmentId: string) => {
      if (modeCapabilities.dictation) {
        // Nghe chép rows enter the queue and play one pass; they must not run
        // the continuous seek or touch the saved Luyện progress.
        dictation.select(segmentId);
        return;
      }
      if (modeCapabilities.drill) {
        handleSelectRiff(segmentId);
        return;
      }
      if (recorder.active) {
        toast.info('Đang thu — dừng bản ghi trước khi tua.');
        return;
      }
      aba.cancel();
      void session.seekToSegment(segmentId);
    },
    [
      aba.cancel,
      dictation.select,
      handleSelectRiff,
      modeCapabilities.dictation,
      modeCapabilities.drill,
      recorder.active,
      session.seekToSegment,
    ],
  );

  const disabledReason = view.isAd
    ? 'Đang quảng cáo — tạm dừng luyện.'
    : view.isLive || view.status === 'live-unsupported'
      ? 'Video live chưa hỗ trợ.'
      : view.videoId === null
        ? 'Mở một video YouTube để bắt đầu.'
        : null;

  const headerLoading =
    !view.video && (view.status === 'loading' || view.transcriptLoading);
  const showVideoHeader =
    view.video !== null || view.videoId !== null || headerLoading;
  const badge =
    view.status === 'manual'
      ? 'A/B'
      : view.video
        ? view.video.track === 'asr'
          ? 'EN · ASR'
          : 'EN · thủ công'
        : '—';
  const thumbnailUrl =
    view.video?.thumbnailUrl ??
    (view.videoId ? `https://i.ytimg.com/vi/${view.videoId}/mqdefault.jpg` : null);

  const failureCopy = view.failure ? transcriptFailureCopy(view.failure) : null;
  // The translation status bar follows the same exposure rule as the card: the
  // last checked/revealed answer stays visible beside the summary.
  const dictationExposed =
    modeCapabilities.dictation && dictation.exposed;
  const showTranslationStatus =
    (!modeCapabilities.dictation || dictationExposed) &&
    translationPreference.enabled &&
    (translation.action !== null ||
      translation.hint !== null ||
      (translation.label.length > 0 && translation.status !== 'ready'));

  const handleOpenManual = () => {
    if (view.status === 'manual') {
      document
        .getElementById('manual-ab-inline')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setManualOpen(true);
  };

  return {
    ...state,
    ...drill,
    onRecordInSidePanel: micHandoff.onRecordInSidePanel,
    handleModeChange,
    handleSegmentSelect,
    disabledReason,
    headerLoading,
    showVideoHeader,
    badge,
    thumbnailUrl,
    failureCopy,
    showTranslationStatus,
    handleOpenManual,
  };
}

export type PanelController = ReturnType<typeof usePanelController>;
