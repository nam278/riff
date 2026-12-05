/**
 * Shared side-panel state: mode, session, preferences, transcript-derived
 * values, lookup and translation. No UI actions here.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { useAiConfig } from '@/features/ai/hooks/useAiConfig';
import { useBtwChat } from '@/features/ai/hooks/useBtwChat';
import { useBtwPreference } from '@/features/ai/hooks/useBtwPreference';
import { useDictation } from '@/features/dictation/hooks/useDictation';
import { useLookupPreference } from '@/features/lookup/hooks/useLookupPreference';
import { useTextLookup } from '@/features/lookup/hooks/useTextLookup';
import { createPanelLookup } from '@/features/lookup/panel-lookup';
import { usePageSubtitlePreference } from '@/features/page-subtitle/hooks/usePageSubtitlePreference';
import { usePageSubtitleStylePreference } from '@/features/page-subtitle/hooks/usePageSubtitleStylePreference';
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
import { previousSegmentText } from '@/lib/translation';

import { usePracticeModePreference } from './hooks/usePracticeModePreference';
import {
  countPracticed,
  nextSegmentId,
  selectActiveSegment,
  selectLoopRange,
} from './rules';
import { useRiffStore } from './store';

export function usePanelState() {
  const [manualOpen, setManualOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const modePreference = usePracticeModePreference();
  const mode = modePreference.mode;
  const modeCapabilities = PRACTICE_MODE_CAPABILITIES[mode];
  const autoScrollPreference = useAutoScrollPreference();
  const pageSubtitlePreference = usePageSubtitlePreference();
  const pageSubtitleStylePreference =
    usePageSubtitleStylePreference(settingsOpen);
  const lookupPreference = useLookupPreference();
  const btwPreference = useBtwPreference();
  const session = useRiffSession(mode);
  useProgressPersistence();
  useAiTranslationCachePersistence();
  const {
    theme,
    style: themeStyle,
    resolved: resolvedTheme,
    setTheme,
    setStyle,
  } = useThemePreference();
  const translationPreference = useTranslationPreference();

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

  // The sentence actually under the video clock, independent of the active
  // mode. A new Nghe chép session starts here, so entering from Xem does not
  // miss the sentence the learner is watching. The selector returns a string,
  // so the panel re-renders only when the playing sentence changes.
  const playingId = useRiffStore(
    useCallback(
      (state) => playingSegmentId(state.segments, state.currentTimeMs),
      [],
    ),
  );

  useEffect(() => {
    if (view.videoId === null || view.status !== 'ready') {
      setManualOpen(false);
    }
  }, [view.videoId, view.status]);

  const dictation = useDictation({
    active: modeCapabilities.dictation,
    videoId: view.videoId,
    segments: view.segments,
    preferredSegmentId: playingId ?? view.activeSegmentId,
    playRangeOnce: session.playRangeOnce,
    stopRiff: session.stopRiff,
    setVideoRate: session.setVideoRate,
    isAd: view.isAd,
  });

  // Nghe chép hides every sentence until it is checked or revealed. Only that
  // exposed sentence may reach translation or selection lookup; the last
  // answered sentence stays exposed beside the summary, but /btw never runs
  // here.
  const dictationExposed =
    modeCapabilities.dictation && dictation.exposed;
  const aiConfig = useAiConfig({
    enabled:
      (!modeCapabilities.dictation || dictationExposed) &&
      ((translationPreference.enabled &&
        (translationPreference.source === 'ai' ||
          (translationPreference.source === 'auto' &&
            translationPreference.preferAiOverOnDevice))) ||
        (!modeCapabilities.dictation && btwPreference.enabled)),
  });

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
  // Xem's view of the playing sentence. Nghe chép uses the same id to seed a
  // new session, but its concealed queue never renders it as playing text.
  const watchSegmentId = modeCapabilities.continuousPlayback ? playingId : null;
  const displayActiveId = modeCapabilities.continuousPlayback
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
  const btwChat = useBtwChat({
    videoId: view.videoId,
    ai: aiConfig,
    title: view.video?.title ?? null,
    channel: view.video?.channel ?? null,
    activeSegment: displayActiveSegment,
    segments: view.segments,
    systemPrompt: btwPreference.systemPrompt,
  });
  useEffect(() => {
    if (!btwPreference.enabled) {
      btwChat.setOpen(false);
    }
  }, [btwChat.setOpen, btwPreference.enabled]);

  const lookupText = useCallback(
    (text: string) =>
      createPanelLookup(
        {
          translationEnabled: translationPreference.enabled,
          translationSource: translationPreference.source,
          preferAiOverOnDevice: translationPreference.preferAiOverOnDevice,
        },
        aiConfig,
      )(text),
    [
      aiConfig,
      translationPreference.enabled,
      translationPreference.preferAiOverOnDevice,
      translationPreference.source,
    ],
  );
  const lookup = useTextLookup({
    // Nghe chép exposes lookup only on the answer area after checking or
    // revealing; hidden sentences never get a lookup hook.
    enabled:
      lookupPreference.enabled &&
      (!modeCapabilities.dictation || dictationExposed),
    selection: lookupPreference.selection,
    doubleClick: lookupPreference.doubleClick,
    autoOpen: lookupPreference.autoOpen,
    videoId: view.videoId,
    lookup: lookupText,
  });
  // Hidden text is never sent to a translator. In Nghe chép only the exposed
  // sentence is a translation source.
  const translationSegment = modeCapabilities.dictation
    ? (dictationExposed ? dictation.currentSegment : null)
    : displayActiveSegment;
  const translationText =
    translationPreference.enabled &&
    translationSegment &&
    translationSegment.text.trim().length > 0
      ? translationSegment.text
      : null;
  // Nghe chép may hide the preceding sentence, so it must never leave the panel
  // as context. The other modes can use the transcript's previous sentence.
  const translationContext = modeCapabilities.dictation
    ? ''
    : previousSegmentText(
        view.segments ?? [],
        translationSegment?.id ?? null,
      );
  const translationRange = translationSegment
    ? {
        startMs: translationSegment.startMs,
        endMs: translationSegment.endMs,
      }
    : null;
  const translation = useRiffTranslation({
    enabled:
      translationPreference.enabled &&
      (!modeCapabilities.dictation || dictationExposed),
    source: translationPreference.source,
    text: translationText,
    context: translationContext,
    range: translationRange,
    videoId: view.videoId,
    tabId: view.tabId,
    ai: aiConfig,
    preferVietnameseCaptions:
      translationPreference.preferVietnameseCaptions,
    preferAiOverOnDevice: translationPreference.preferAiOverOnDevice,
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
    enabled: translationPreference.enabled && !modeCapabilities.dictation,
    source: translationPreference.source,
    preferAiOverOnDevice: translationPreference.preferAiOverOnDevice,
    preferVietnameseCaptions:
      translationPreference.preferVietnameseCaptions,
    resolvedSource: translation.activeSource,
    activeStatus: translation.status,
    activeFailure: translation.failureReason,
    activeAiFallback: translation.aiFallback,
    videoId: view.videoId,
    segments: modeCapabilities.dictation ? [] : (view.segments ?? []),
    activeId: modeCapabilities.dictation
      ? null
      : (displayActiveSegment?.id ?? null),
    visibleIds: modeCapabilities.dictation ? [] : visibleIds,
    youtubeCues: modeCapabilities.dictation ? null : translation.cues,
    youtubeFallbackCues: modeCapabilities.dictation
      ? null
      : translation.fallbackCues,
    youtubeCuesTranslated: modeCapabilities.dictation
      ? null
      : translation.cuesTranslated,
    activeTranslation: modeCapabilities.dictation
      ? null
      : translation.translation,
    ensureYoutubeFallback: translation.ensureYoutubeFallback,
    youtubeFallbackPending: translation.youtubeFallbackPending,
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
    pageSubtitlePreference,
    pageSubtitleStylePreference,
    lookupPreference,
    btw: {
      enabled: btwPreference.enabled,
      setEnabled: btwPreference.setEnabled,
      systemPrompt: btwPreference.systemPrompt,
      setSystemPrompt: btwPreference.setSystemPrompt,
      resetSystemPrompt: btwPreference.resetSystemPrompt,
      ...btwChat,
    },
    session,
    theme,
    themeStyle,
    resolvedTheme,
    setTheme,
    setStyle,
    translationPreference,
    aiConfig,
    manualOpen,
    setManualOpen,
    settingsOpen,
    setSettingsOpen,
    view,
    dictation,
    range,
    practiced,
    riffCount,
    activeSegment,
    controlsDisabled,
    manualDisabled,
    watchSegmentId,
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
