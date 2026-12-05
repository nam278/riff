import { describe, expect, it } from 'vitest';

import type { TranscriptResult, VideoState } from '@/lib/messages';
import {
  classifyTranscriptResponse,
  isCommandResponse,
  isRouteError,
  isRouteResponse,
  isSegment,
  isTranscriptResult,
  isVideoState,
  shouldRetryTranscript,
} from '@/app/sidepanel/guards';

const VIDEO_STATE: VideoState = {
  tabId: 7,
  videoId: 'dQw4w9WgXcQ',
  currentTime: 12,
  duration: 120,
  paused: true,
  hasVideo: true,
  isLive: false,
  isAd: false,
  tabVisible: true,
};

const TRANSCRIPT: TranscriptResult = {
  ok: true,
  videoId: 'dQw4w9WgXcQ',
  title: 'A talk',
  channel: 'A channel',
  durationMs: 120_000,
  thumbnailUrl: 'https://i.ytimg.com/vi/x/mqdefault.jpg',
  track: 'manual',
  lang: 'en',
  format: 'srv3',
  segments: [{ id: 'seg_1000', startMs: 1000, endMs: 5000, text: 'hello' }],
  parserVersion: 2,
};

describe('side-panel route guards', () => {
  it('accepts a full VideoState and rejects missing fields', () => {
    expect(isVideoState(VIDEO_STATE)).toBe(true);
    expect(isVideoState({ ...VIDEO_STATE, tabId: '7' })).toBe(false);
    expect(isVideoState({ ...VIDEO_STATE, hasVideo: undefined })).toBe(false);
    expect(isVideoState({ ...VIDEO_STATE, tabVisible: undefined })).toBe(false);
    expect(isVideoState(null)).toBe(false);
  });

  it('accepts transcript success and failure variants', () => {
    expect(isTranscriptResult(TRANSCRIPT)).toBe(true);
    expect(
      isTranscriptResult({ ...TRANSCRIPT, translated: true }),
    ).toBe(true);
    expect(
      isTranscriptResult({ ...TRANSCRIPT, translated: 'yes' }),
    ).toBe(false);
    expect(isTranscriptResult({ ok: false, reason: 'no-captions' })).toBe(true);
    expect(isTranscriptResult({ ok: false, reason: 'made-up' })).toBe(false);
    expect(
      isTranscriptResult({
        ...TRANSCRIPT,
        segments: [{ id: 'seg_1000', startMs: 1000, endMs: 1000, text: '' }],
      }),
    ).toBe(false);
  });

  it('validates segments independently', () => {
    expect(isSegment({ id: 'seg_1', startMs: 1, endMs: 2, text: 'x' })).toBe(true);
    expect(isSegment({ id: '', startMs: 1, endMs: 2, text: 'x' })).toBe(false);
    expect(isSegment({ id: 'seg_1', startMs: 2, endMs: 2, text: 'x' })).toBe(false);
  });

  it('distinguishes route errors from command errors', () => {
    expect(isRouteError({ ok: false, error: 'no-youtube-tab' })).toBe(true);
    expect(isRouteError({ ok: false, error: 'not-watch-page' })).toBe(true);
    expect(isRouteError({ ok: false, error: 'ad' })).toBe(false);

    expect(isCommandResponse({ ok: true })).toBe(true);
    expect(isCommandResponse({ ok: false, error: 'ad' })).toBe(true);
    expect(isCommandResponse({ ok: false, error: 1 })).toBe(false);
  });

  it('accepts every RouteResponse shape and rejects noise', () => {
    expect(isRouteResponse(VIDEO_STATE)).toBe(true);
    expect(isRouteResponse(TRANSCRIPT)).toBe(true);
    expect(isRouteResponse({ ok: false, error: 'route-failed' })).toBe(true);
    expect(isRouteResponse({ ok: true })).toBe(true);
    expect(isRouteResponse(undefined)).toBe(false);
    expect(isRouteResponse({ hello: 'world' })).toBe(false);
  });

  it('classifies transcript replies for the load and refresh paths', () => {
    expect(classifyTranscriptResponse(TRANSCRIPT)).toEqual({
      kind: 'success',
      result: TRANSCRIPT,
    });
    expect(classifyTranscriptResponse({ ok: false, reason: 'no-captions' })).toEqual({
      kind: 'failure',
      reason: 'no-captions',
    });
    expect(
      classifyTranscriptResponse({ ok: false, error: 'no-youtube-tab' }),
    ).toEqual({ kind: 'route-error', error: 'no-youtube-tab' });
    expect(classifyTranscriptResponse(null)).toEqual({ kind: 'unreachable' });
    expect(classifyTranscriptResponse({ ok: true })).toEqual({ kind: 'invalid' });
  });

  it('retries foreground transport races and one transient transcript failure', () => {
    const unreachable = classifyTranscriptResponse(null);
    const contentUnavailable = classifyTranscriptResponse({
      ok: false,
      error: 'content-unavailable',
    });

    expect(
      shouldRetryTranscript(unreachable, { background: false, retries: 0 }),
    ).toBe(true);
    expect(
      shouldRetryTranscript(contentUnavailable, { background: false, retries: 2 }),
    ).toBe(true);
    expect(
      shouldRetryTranscript(contentUnavailable, { background: false, retries: 3 }),
    ).toBe(false);
    expect(
      shouldRetryTranscript(unreachable, { background: true, retries: 0 }),
    ).toBe(false);
    expect(
      shouldRetryTranscript(
        { kind: 'route-error', error: 'no-youtube-tab' },
        { background: false, retries: 0 },
      ),
    ).toBe(false);

    for (const reason of ['fetch-failed', 'empty-track', 'parse-failed'] as const) {
      expect(
        shouldRetryTranscript(
          { kind: 'failure', reason },
          { background: false, retries: 0 },
        ),
      ).toBe(true);
      expect(
        shouldRetryTranscript(
          { kind: 'failure', reason },
          { background: false, retries: 1 },
        ),
      ).toBe(false);
      expect(
        shouldRetryTranscript(
          { kind: 'failure', reason },
          { background: true, retries: 0 },
        ),
      ).toBe(false);
      expect(
        shouldRetryTranscript(
          { kind: 'failure', reason },
          { background: false, retries: 0, adShowing: true },
        ),
      ).toBe(false);
    }

    for (const reason of ['no-captions', 'not-translatable', 'blocked'] as const) {
      expect(
        shouldRetryTranscript(
          { kind: 'failure', reason },
          { background: false, retries: 0 },
        ),
      ).toBe(false);
    }

    expect(
      shouldRetryTranscript(
        { kind: 'invalid' },
        { background: false, retries: 0 },
      ),
    ).toBe(false);
    expect(
      shouldRetryTranscript(
        { kind: 'success', result: TRANSCRIPT },
        { background: false, retries: 0 },
      ),
    ).toBe(false);
  });
});
