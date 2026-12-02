/**
 * Video identity, transcript and failure actions. Chrome-free: callers pass
 * already-validated replies into these methods.
 */

import type { StoreApi } from 'zustand';

import { defaultManualDraft, type PanelStatus } from '../rules';
import {
  metaFromRecord,
  metaFromTranscript,
  pickActiveSegmentId,
  resetRiffDataForVideoChange,
} from './initial';
import type { RiffActions, RiffStore } from './types';

type Set = StoreApi<RiffStore>['setState'];
type Get = StoreApi<RiffStore>['getState'];

type VideoActions = Pick<
  RiffActions,
  | 'applyVideoState'
  | 'markNoYouTubeTab'
  | 'markContentUnavailable'
  | 'markRouteError'
  | 'resetForVideoChange'
  | 'beginTranscriptLoad'
  | 'applyTranscript'
  | 'applyCachedTranscript'
  | 'applyTranscriptFailure'
>;

export function createVideoActions(set: Set, get: Get): VideoActions {
  return {
    applyVideoState(videoState) {
      const state = get();
      const tabId = videoState.tabId;
      const videoId = videoState.videoId;
      const currentTimeMs = Math.max(
        0,
        Math.round(Number.isFinite(videoState.currentTime) ? videoState.currentTime * 1000 : 0),
      );
      const durationMs = Math.max(
        0,
        Math.round(Number.isFinite(videoState.duration) ? videoState.duration * 1000 : 0),
      );
      const identityChanged = state.tabId !== tabId || state.videoId !== videoId;
      const noVideo = !videoState.hasVideo || videoId === null;

      if (noVideo) {
        if (
          state.status === 'no-video' &&
          state.tabId === tabId &&
          state.videoId === null
        ) {
          set({
            currentTimeMs,
            durationMs,
            paused: videoState.paused,
            isAd: videoState.isAd,
            isLive: videoState.isLive,
          });
          return { reset: false };
        }

        set({
          ...resetRiffDataForVideoChange(state, {
            status: 'no-video',
            tabId,
            videoId: null,
            currentTimeMs,
            durationMs,
            paused: videoState.paused,
            isAd: videoState.isAd,
            isLive: videoState.isLive,
            transcriptLoading: false,
          }),
        });
        return { reset: true };
      }

      if (identityChanged) {
        set({
          ...resetRiffDataForVideoChange(state, {
            status: videoState.isLive ? 'live-unsupported' : 'loading',
            tabId,
            videoId,
            currentTimeMs,
            durationMs,
            paused: videoState.paused,
            isAd: videoState.isAd,
            isLive: videoState.isLive,
            transcriptLoading: !videoState.isLive,
          }),
        });
        return { reset: true };
      }

      set({
        currentTimeMs,
        durationMs,
        paused: videoState.paused,
        isAd: videoState.isAd,
        isLive: videoState.isLive,
        ...(videoState.isLive && state.status !== 'live-unsupported'
          ? {
              status: 'live-unsupported' as const,
              transcriptLoading: false,
              segments: null,
              video: null,
              failure: null,
              activeSegmentId: null,
              rangeSource: 'segment' as const,
              manualDraft: { aMs: null, bMs: null },
            }
          : {}),
      });
      return { reset: false };
    },

    markNoYouTubeTab() {
      const state = get();
      if (state.status === 'no-youtube-tab' && state.videoId === null) {
        return;
      }
      set({
        ...resetRiffDataForVideoChange(state, {
          status: 'no-youtube-tab',
          tabId: null,
          videoId: null,
          currentTimeMs: 0,
          durationMs: 0,
          paused: true,
          isAd: false,
          isLive: false,
          transcriptLoading: false,
        }),
      });
    },

    markContentUnavailable() {
      const state = get();
      if (state.status === 'content-unavailable' && state.videoId === null) {
        return;
      }
      set({
        ...resetRiffDataForVideoChange(state, {
          status: 'content-unavailable',
          tabId: null,
          videoId: null,
          currentTimeMs: 0,
          durationMs: 0,
          paused: true,
          isAd: false,
          isLive: false,
          transcriptLoading: false,
        }),
      });
    },

    markRouteError(code) {
      const state = get();
      set({
        ...resetRiffDataForVideoChange(state, {
          status: 'error',
          routeError: code,
          transcriptLoading: false,
        }),
      });
    },

    resetForVideoChange() {
      const state = get();
      set({
        ...resetRiffDataForVideoChange(state, {
          status: 'loading',
          transcriptLoading: true,
        }),
      });
    },

    beginTranscriptLoad(videoId) {
      const state = get();
      if (state.videoId !== videoId || state.isLive) {
        return;
      }
      set({
        status: 'loading',
        transcriptLoading: true,
        failure: null,
        routeError: null,
        segments: null,
        video: null,
        activeSegmentId: null,
        activeMarkId: null,
        rangeSource: 'segment',
        manualDraft: { aMs: null, bMs: null },
        loopPhase: 'idle',
      });
    },

    applyTranscript(result) {
      const state = get();
      if (state.videoId !== result.videoId) {
        return;
      }
      if (result.segments.length === 0) {
        get().applyTranscriptFailure('empty-track');
        return;
      }

      const activeSegmentId = pickActiveSegmentId(
        result.segments,
        state.progress.activeSegmentId,
      );
      set({
        status: 'ready',
        segments: result.segments,
        video: metaFromTranscript(result),
        failure: null,
        routeError: null,
        transcriptLoading: false,
        durationMs:
          result.durationMs > 0 ? Math.round(result.durationMs) : state.durationMs,
        activeSegmentId,
        activeMarkId: null,
        rangeSource: 'segment',
        manualDraft: { aMs: null, bMs: null },
        loopPhase: 'idle',
        progress: {
          ...state.progress,
          activeSegmentId,
          lastOpenedAt: Date.now(),
        },
      });
    },

    applyCachedTranscript(record) {
      const state = get();
      if (state.videoId !== record.videoId) {
        return;
      }
      if (record.transcript.segments.length === 0) {
        get().applyTranscriptFailure('empty-track');
        return;
      }

      const activeSegmentId = pickActiveSegmentId(
        record.transcript.segments,
        state.progress.activeSegmentId,
      );
      set({
        status: 'ready',
        segments: record.transcript.segments,
        video: metaFromRecord(record),
        failure: null,
        routeError: null,
        transcriptLoading: false,
        durationMs: record.durationMs > 0 ? Math.round(record.durationMs) : state.durationMs,
        activeSegmentId,
        activeMarkId: null,
        rangeSource: 'segment',
        manualDraft: { aMs: null, bMs: null },
        loopPhase: 'idle',
        progress: {
          ...state.progress,
          activeSegmentId,
          lastOpenedAt: Date.now(),
        },
      });
    },

    applyTranscriptFailure(reason) {
      const state = get();
      const manual = reason !== 'no-video' && reason !== 'live-unsupported';
      const draft = manual ? defaultManualDraft(state.currentTimeMs, state.durationMs) : { aMs: null, bMs: null };
      const status: PanelStatus =
        reason === 'no-video'
          ? 'no-video'
          : reason === 'live-unsupported'
            ? 'live-unsupported'
            : 'manual';

      set({
        status,
        failure: reason,
        routeError: null,
        transcriptLoading: false,
        segments: null,
        videoId: reason === 'no-video' ? null : state.videoId,
        video: reason === 'live-unsupported' ? state.video : null,
        activeSegmentId: null,
        activeMarkId: null,
        rangeSource: manual ? 'manual' : 'segment',
        manualDraft: draft,
        loopPhase: 'idle',
        progress: { ...state.progress, activeSegmentId: null },
      });
    },
  };
}
