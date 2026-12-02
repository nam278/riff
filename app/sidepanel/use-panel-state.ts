/**
 * Shared side-panel state: mode, session, preferences, transcript-derived
 * values, lookup and translation. No UI actions here.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { useAiConfig } from '@/features/ai/hooks/useAiConfig';
import { useBtwPreference } from '@/features/ai/hooks/useBtwPreference';
import { useLookupPreference } from '@/features/lookup/hooks/useLookupPreference';
import { useTextLookup } from '@/features/lookup/hooks/useTextLookup';
import { useProgressPersistence } from '@/features/session/hooks/useProgressPersistence';
import { useRiffSession } from '@/features/session/hooks/useRiffSession';
import { useThemePreference } from '@/features/settings/hooks/useThemePreference';
import { useAutoScrollPreference } from '@/features/transcript/hooks/useAutoScrollPreference';
import {
  clearPersistentAiTranslationCache,
  forgetAiTranslationVideo as forgetAiTranslationVideoCache,
} from '@/features/translation/ai-translation-cache';
import { useAiTranslationCachePersistence } from '@/features/translation/hooks/useAiTranslationCachePersistence';
import { useRiffTranslation } from '@/features/translation/hooks/useRiffTranslation';
import { useSegmentTranslations } from '@/features/translation/hooks/useSegmentTranslations';
import { useTranslationPreference } from '@/features/translation/hooks/useTranslationPreference';
import { cueForText } from '@/lib/cues';
import { PRACTICE_MODE_CAPABILITIES, playingSegmentId } from '@/lib/modes';

import { usePracticeModePreference } from './hooks/usePracticeModePreference';
import {
  countPracticed,
  nextSegmentId,
  selectActiveSegment,
  selectLoopRange,
} from './rules';
import { useRiffStore } from './store';

export function usePanelState() {
  const modePreference = usePracticeModePreference();
  const mode = modePreference.mode;
  const modeCapabilities = PRACTICE_MODE_CAPABILITIES[mode];
  const autoScrollPreference = useAutoScrollPreference();
  const lookupPreference = useLookupPreference();
  const btwPreference = useBtwPreference();
  const session = useRiffSession(mode);
  useProgressPersistence();
  useAiTranslationCachePersistence();
  const { theme, style: themeStyle, setTheme, setStyle } = useThemePreference();
  const translationPreference = useTranslationPreference();
  const aiConfig = useAiConfig({
    enabled:
      (translationPreference.enabled &&
        translationPreference.source === 'ai') ||
      btwPreference.enabled,
  });
  const [manualOpen, setManualOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [btwOpen, setBtwOpen] = useState(false);
  const [btwQuestion, setBtwQuestion] = useState('');
  const [btwSeed, setBtwSeed] = useState(0);

  const view = useRiffStore(
    useShallow((state) => ({
      status: state.status,
      tabId: state.tabId,
      videoId: state.videoId,
      video: state.video,
      segments: state.segments,
      failure: state.failure,
      routeError: state.routeError,
      durationMs: state.durationMs,
      paused: state.paused,
      isAd: state.isAd,
      isLive: state.isLive,
      transcriptLoading: state.transcriptLoading,
      activeSegmentId: state.activeSegmentId,
      activeMarkId: state.activeMarkId,
      rangeSource: state.rangeSource,
      manualDraft: state.manualDraft,
      rate: state.rate,
      loopPhase: state.loopPhase,
      loopDoneCount: state.loopDoneCount,
      progress: state.progress,
    })),
  );

  useEffect(() => {
    if (view.videoId === null || view.status !== 'ready') {
      setManualOpen(false);
    }
  }, [view.videoId, view.status]);

  // `/btw` freezes the video/sentence it was opened with. Any video switch
  // (including A → B) must close it rather than mix two transcripts.
  const lastVideoIdRef = useRef(view.videoId);
  useEffect(() => {
    if (lastVideoIdRef.current === view.videoId) {
      return;
    }
    lastVideoIdRef.current = view.videoId;
    setBtwOpen(false);
  }, [view.videoId]);

  useEffect(() => {
    if (!btwPreference.enabled) {
      setBtwOpen(false);
    }
  }, [btwPreference.enabled]);

  const openBtw = useCallback((question: string) => {
    setBtwQuestion(question);
    setBtwSeed((value) => value + 1);
    setBtwOpen(true);
  }, []);

  const range = useMemo(
    () => selectLoopRange(view),
    [
      view.activeMarkId,
      view.activeSegmentId,
      view.manualDraft,
      view.rangeSource,
      view.segments,
    ],
  );
  const practiced = countPracticed(view.progress, view.segments);
  const riffCount = view.segments?.length ?? 0;
  const activeIndex = view.segments
    ? view.segments.findIndex((segment) => segment.id === view.activeSegmentId)
    : -1;
  const rangeLabel = !range
    ? 'Chưa chọn riff'
    : range.source === 'manual'
      ? 'A/B thủ công'
      : activeIndex >= 0
        ? `Câu ${activeIndex + 1}`
        : 'Riff';

  const controlsDisabled =
    view.isAd || view.isLive || view.status === 'live-unsupported' || view.videoId === null;
  const manualDisabled =
    controlsDisabled ||
    view.status === 'loading' ||
    view.transcriptLoading ||
    view.videoId === null;

  const activeSegment = useMemo(
    () => selectActiveSegment(view),
    [view.segments, view.activeSegmentId],
  );
  // Subscribe to the *derived* sentence, not the raw clock. The selector runs
  // on every store update, but the panel only re-renders when the playing riff
  // actually changes instead of on every poll tick.
  const watchSegmentId = useRiffStore(
    useCallback(
      (state) =>
        mode === 'watch'
          ? playingSegmentId(state.segments, state.currentTimeMs)
          : null,
      [mode],
    ),
  );
  const displayActiveId =
    mode === 'watch'
      ? (watchSegmentId ?? view.activeSegmentId)
      : view.activeSegmentId;
  const displayActiveSegment = useMemo(
    () =>
      view.segments && displayActiveId
        ? (view.segments.find((segment) => segment.id === displayActiveId) ??
          null)
        : null,
    [displayActiveId, view.segments],
  );
  const lookup = useTextLookup({
    enabled: lookupPreference.enabled,
    selection: lookupPreference.selection,
    doubleClick: lookupPreference.doubleClick,
    autoOpen: lookupPreference.autoOpen,
    videoId: view.videoId,
  });
  const translationText =
    translationPreference.enabled &&
    displayActiveSegment &&
    displayActiveSegment.text.trim().length > 0
      ? displayActiveSegment.text
      : null;
  const translationRange = displayActiveSegment
    ? {
        startMs: displayActiveSegment.startMs,
        endMs: displayActiveSegment.endMs,
      }
    : null;
  const translation = useRiffTranslation({
    enabled: translationPreference.enabled,
    source: translationPreference.source,
    text: translationText,
    range: translationRange,
    videoId: view.videoId,
    tabId: view.tabId,
    ai: aiConfig,
  });
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const handleVisibleChange = useCallback((ids: string[]) => {
    setVisibleIds(ids);
  }, []);
  const clearAiCache = useCallback(async () => {
    await clearPersistentAiTranslationCache();
  }, []);
  const forgetVideo = useCallback(async (videoId: string) => {
    await forgetAiTranslationVideoCache(videoId);
  }, []);
  const segmentTranslations = useSegmentTranslations({
    enabled: translationPreference.enabled,
    source: translationPreference.source,
    resolvedSource: translation.activeSource,
    activeStatus: translation.status,
    activeFailure: translation.failureReason,
    videoId: view.videoId,
    segments: view.segments ?? [],
    activeId: displayActiveSegment?.id ?? null,
    visibleIds,
    youtubeCues: translation.cues,
    activeTranslation: translation.translation,
    ai: aiConfig,
  });
  const riffDurationMs = range ? range.endMs - range.startMs : 0;
  const cue = useMemo(
    () => (activeSegment ? cueForText(activeSegment.text) : null),
    [activeSegment],
  );
  const nextRiffId = nextSegmentId(view.segments, view.activeSegmentId);

  return {
    modePreference,
    mode,
    modeCapabilities,
    autoScrollPreference,
    lookupPreference,
    btw: {
      enabled: btwPreference.enabled,
      setEnabled: btwPreference.setEnabled,
      open: btwOpen,
      seed: btwSeed,
      question: btwQuestion,
      openWith: openBtw,
      setOpen: setBtwOpen,
    },
    session,
    theme,
    themeStyle,
    setTheme,
    setStyle,
    translationPreference,
    aiConfig,
    manualOpen,
    setManualOpen,
    settingsOpen,
    setSettingsOpen,
    view,
    range,
    practiced,
    riffCount,
    rangeLabel,
    controlsDisabled,
    manualDisabled,
    watchSegmentId,
    displayActiveSegment,
    lookup,
    translation,
    segmentTranslations,
    riffDurationMs,
    cue,
    nextRiffId,
    handleVisibleChange,
    clearAiCache,
    forgetVideo,
  };
}

export type PanelState = ReturnType<typeof usePanelState>;
