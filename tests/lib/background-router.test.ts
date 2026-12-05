import { describe, expect, it, vi } from 'vitest';

import {
  isContentEvent,
  isLoopEvent,
  isMicPermissionMessage,
  routeMessage,
  type RouterPorts,
  type RouterTab,
} from '@/lib/background-router';
import type {
  ContentVideoState,
  Msg,
  TranscriptResult,
} from '@/lib/messages';

const VIDEO_ID = 'dQw4w9WgXcQ';
const YOUTUBE_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`;
const TAB_ID = 7;

const CONTENT_STATE: ContentVideoState = {
  videoId: VIDEO_ID,
  currentTime: 12,
  duration: 598,
  paused: true,
  hasVideo: true,
  isLive: false,
  isAd: false,
  tabVisible: true,
};

function tab(url: string | undefined = YOUTUBE_URL, id = TAB_ID): RouterTab {
  return { id, url };
}

function createPorts(overrides: Partial<RouterPorts> = {}): RouterPorts {
  return {
    getTab: vi.fn(async () => tab()),
    queryActiveTab: vi.fn(async () => tab()),
    sendToTab: vi.fn(async () => ({ ok: true })),
    fetchFallback: vi.fn(
      async (): Promise<TranscriptResult> => ({ ok: false, reason: 'no-captions' }),
    ),
    ...overrides,
  };
}

/** Routes a transcript request; `GET_VIDEO_STATE` answers with `state`. */
function transcriptPorts(options: {
  content: TranscriptResult;
  state?: ContentVideoState;
  stateError?: boolean;
}): RouterPorts {
  const sendToTab = vi.fn(async (_tabId: number, message: Msg) => {
    if (message.type === 'GET_VIDEO_STATE') {
      if (options.stateError) {
        throw new Error('content gone');
      }
      return options.state ?? CONTENT_STATE;
    }
    return options.content;
  });

  return createPorts({ sendToTab });
}

describe('routeMessage', () => {
  it('rejects values that are not side-panel commands', async () => {
    const ports = createPorts();

    await expect(routeMessage(null, ports)).resolves.toEqual({
      ok: false,
      error: 'invalid-message',
    });
    await expect(
      routeMessage({ type: 'UNKNOWN_COMMAND' }, ports),
    ).resolves.toEqual({ ok: false, error: 'invalid-message' });
    await expect(
      routeMessage({ type: 'FETCH_TRANSCRIPT', videoId: '' }, ports),
    ).resolves.toEqual({ ok: false, error: 'invalid-message' });
    await expect(
      routeMessage(
        {
          type: 'FETCH_TRANSCRIPT',
          videoId: VIDEO_ID,
          translateTo: 'vi',
          preferNativeVi: 'yes',
        },
        ports,
      ),
    ).resolves.toEqual({ ok: false, error: 'invalid-message' });
    await expect(
      routeMessage({ type: 'STOP', tabId: 'seven' }, ports),
    ).resolves.toEqual({ ok: false, error: 'invalid-message' });
    await expect(
      routeMessage({ type: 'SEEK_TO', timeMs: -1 }, ports),
    ).resolves.toEqual({ ok: false, error: 'invalid-message' });
    await expect(
      routeMessage({ type: 'SEEK_TO', timeMs: Number.NaN }, ports),
    ).resolves.toEqual({ ok: false, error: 'invalid-message' });
    await expect(
      routeMessage({ type: 'SEEK_TO', timeMs: 1000, play: 'yes' }, ports),
    ).resolves.toEqual({ ok: false, error: 'invalid-message' });
    expect(ports.sendToTab).not.toHaveBeenCalled();
  });

  it('refuses a supplied tabId whose tab is not YouTube', async () => {
    const getTab = vi.fn(async () => tab('https://example.com/watch?v=x'));
    const ports = createPorts({ getTab });

    await expect(
      routeMessage({ type: 'STOP', tabId: 42 }, ports),
    ).resolves.toEqual({ ok: false, error: 'no-youtube-tab' });

    expect(getTab).toHaveBeenCalledWith(42);
    expect(ports.queryActiveTab).not.toHaveBeenCalled();
    expect(ports.sendToTab).not.toHaveBeenCalled();
  });

  it('refuses a supplied tabId when the tab is gone', async () => {
    const getTab = vi.fn(async (): Promise<RouterTab> => {
      throw new Error('No tab with id: 42');
    });
    const ports = createPorts({ getTab });

    await expect(
      routeMessage({ type: 'PLAY_RIFF', tabId: 42, startMs: 0, endMs: 1000, rate: 1, repeats: 1, gapMs: 0 }, ports),
    ).resolves.toEqual({ ok: false, error: 'no-youtube-tab' });
    expect(ports.sendToTab).not.toHaveBeenCalled();
  });

  it('refuses a non-YouTube active tab', async () => {
    const ports = createPorts({
      queryActiveTab: vi.fn(async () => tab('https://vimeo.com/1')),
    });

    await expect(routeMessage({ type: 'STOP' }, ports)).resolves.toEqual({
      ok: false,
      error: 'no-youtube-tab',
    });
    expect(ports.sendToTab).not.toHaveBeenCalled();
  });

  it('refuses when no active tab is available', async () => {
    const ports = createPorts({
      queryActiveTab: vi.fn(async () => undefined),
    });

    await expect(routeMessage({ type: 'STOP' }, ports)).resolves.toEqual({
      ok: false,
      error: 'no-youtube-tab',
    });
  });

  it('routes to the active YouTube tab when no tabId is supplied', async () => {
    const sendToTab = vi.fn(async () => ({ ok: true }));
    const ports = createPorts({ sendToTab });

    await expect(routeMessage({ type: 'STOP' }, ports)).resolves.toEqual({
      ok: true,
    });

    expect(ports.queryActiveTab).toHaveBeenCalledTimes(1);
    expect(sendToTab).toHaveBeenCalledWith(TAB_ID, { type: 'STOP' });
  });

  it('maps a missing or dead content script to content-unavailable', async () => {
    const rejecting = createPorts({
      sendToTab: vi.fn(async () => {
        throw new Error('Receiving end does not exist');
      }),
    });
    await expect(routeMessage({ type: 'STOP' }, rejecting)).resolves.toEqual({
      ok: false,
      error: 'content-unavailable',
    });

    const empty = createPorts({
      sendToTab: vi.fn(async () => undefined),
    });
    await expect(routeMessage({ type: 'STOP' }, empty)).resolves.toEqual({
      ok: false,
      error: 'content-unavailable',
    });
  });

  it('routes a SEEK_TO command to the resolved YouTube tab', async () => {
    const sendToTab = vi.fn(async () => ({ ok: true }));
    const ports = createPorts({ sendToTab });

    await expect(
      routeMessage(
        { type: 'SEEK_TO', tabId: TAB_ID, timeMs: 12_500, play: false },
        ports,
      ),
    ).resolves.toEqual({ ok: true });

    expect(sendToTab).toHaveBeenCalledWith(TAB_ID, {
      type: 'SEEK_TO',
      tabId: TAB_ID,
      timeMs: 12_500,
      play: false,
    });
  });

  it('routes an in-page panel open to an explicit watch tab', async () => {
    const sendToTab = vi.fn(async () => ({ ok: true }));
    const getTab = vi.fn(async () => tab(YOUTUBE_URL, 42));
    const ports = createPorts({ sendToTab, getTab });

    await expect(
      routeMessage({ type: 'OPEN_IN_PAGE_PANEL', tabId: 42 }, ports),
    ).resolves.toEqual({ ok: true });

    expect(getTab).toHaveBeenCalledWith(42);
    expect(ports.queryActiveTab).not.toHaveBeenCalled();
    expect(sendToTab).toHaveBeenCalledWith(42, {
      type: 'OPEN_IN_PAGE_PANEL',
      tabId: 42,
    });
  });

  it('routes an in-page panel close to the active watch tab', async () => {
    const sendToTab = vi.fn(async () => ({ ok: true }));
    const ports = createPorts({ sendToTab });

    await expect(
      routeMessage({ type: 'CLOSE_IN_PAGE_PANEL' }, ports),
    ).resolves.toEqual({ ok: true });

    expect(ports.queryActiveTab).toHaveBeenCalledTimes(1);
    expect(sendToTab).toHaveBeenCalledWith(TAB_ID, {
      type: 'CLOSE_IN_PAGE_PANEL',
    });
  });

  it('refuses panel commands on a YouTube page that is not /watch', async () => {
    for (const url of [
      'https://www.youtube.com/',
      `https://www.youtube.com/shorts/${VIDEO_ID}`,
      `https://www.youtube.com/embed/${VIDEO_ID}`,
    ]) {
      const ports = createPorts({
        queryActiveTab: vi.fn(async () => tab(url)),
      });

      await expect(
        routeMessage({ type: 'OPEN_IN_PAGE_PANEL' }, ports),
      ).resolves.toEqual({ ok: false, error: 'not-watch-page' });
      expect(ports.sendToTab).not.toHaveBeenCalled();
    }
  });

  it('refuses panel commands on a non-YouTube tab', async () => {
    const ports = createPorts({
      queryActiveTab: vi.fn(async () => tab('https://example.com/watch?v=x')),
    });

    await expect(
      routeMessage({ type: 'CLOSE_IN_PAGE_PANEL' }, ports),
    ).resolves.toEqual({ ok: false, error: 'no-youtube-tab' });
    expect(ports.sendToTab).not.toHaveBeenCalled();
  });

  it('reports a missing in-page host as content-unavailable', async () => {
    const ports = createPorts({
      sendToTab: vi.fn(async () => {
        throw new Error('Receiving end does not exist');
      }),
    });

    await expect(
      routeMessage({ type: 'OPEN_IN_PAGE_PANEL' }, ports),
    ).resolves.toEqual({ ok: false, error: 'content-unavailable' });
  });

  it('returns a validated GET_VIDEO_STATE with the resolved tabId', async () => {
    const ports = createPorts({
      sendToTab: vi.fn(async () => CONTENT_STATE),
    });

    await expect(routeMessage({ type: 'GET_VIDEO_STATE' }, ports)).resolves.toEqual({
      ...CONTENT_STATE,
      tabId: TAB_ID,
    });
  });

  it('rejects a malformed content video state', async () => {
    const ports = createPorts({
      sendToTab: vi.fn(async () => ({ ok: true })),
    });

    await expect(routeMessage({ type: 'GET_VIDEO_STATE' }, ports)).resolves.toEqual({
      ok: false,
      error: 'content-unavailable',
    });
  });

  it('passes a content command failure through unchanged', async () => {
    const ports = createPorts({
      sendToTab: vi.fn(async () => ({ ok: false, error: 'ad' })),
    });

    await expect(routeMessage({ type: 'PLAY_RIFF' }, ports)).resolves.toEqual({
      ok: false,
      error: 'ad',
    });
  });

  it('rejects a malformed content command response', async () => {
    const ports = createPorts({
      sendToTab: vi.fn(async () => ({ ok: false })),
    });

    await expect(routeMessage({ type: 'SET_RATE' }, ports)).resolves.toEqual({
      ok: false,
      error: 'content-unavailable',
    });
  });

  it('returns route-failed when an unexpected port rejects', async () => {
    const ports = createPorts({
      sendToTab: vi.fn(async (_tabId: number, message: Msg) => {
        if (message.type === 'GET_VIDEO_STATE') {
          return CONTENT_STATE;
        }
        return { ok: false, reason: 'no-captions' };
      }),
      fetchFallback: vi.fn(async () => {
        throw new Error('fallback exploded');
      }),
    });

    await expect(
      routeMessage({ type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID }, ports),
    ).resolves.toEqual({ ok: false, error: 'route-failed' });
  });
});

describe('transcript routing', () => {
  it('returns content captions without touching the fallback', async () => {
    const content: TranscriptResult = {
      ok: true,
      videoId: VIDEO_ID,
      title: 'A talk',
      channel: 'A channel',
      durationMs: 598_000,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      track: 'manual',
      lang: 'en',
      format: 'srv3',
      segments: [{ id: 'seg_0', startMs: 0, endMs: 1000, text: 'Hello' }],
      parserVersion: 2,
    };
    const ports = transcriptPorts({ content });
    const fetchFallback = ports.fetchFallback as ReturnType<typeof vi.fn>;

    await expect(
      routeMessage({ type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID }, ports),
    ).resolves.toEqual(content);

    expect(fetchFallback).not.toHaveBeenCalled();
    expect(ports.sendToTab).toHaveBeenCalledTimes(1);
  });

  it('does not fall back for definitive content failures', async () => {
    for (const reason of [
      'login-required',
      'live-unsupported',
      'blocked',
      'parse-failed',
      'no-video',
    ] as const) {
      const ports = transcriptPorts({ content: { ok: false, reason } });
      const fetchFallback = ports.fetchFallback as ReturnType<typeof vi.fn>;

      await expect(
        routeMessage({ type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID }, ports),
      ).resolves.toEqual({ ok: false, reason });

      expect(fetchFallback).not.toHaveBeenCalled();
      expect(ports.sendToTab).toHaveBeenCalledTimes(1);
    }
  });

  it('maps a content no-captions answer with no video in the tab to no-video', async () => {
    const ports = transcriptPorts({
      content: { ok: false, reason: 'no-captions' },
      state: { ...CONTENT_STATE, hasVideo: false },
    });
    const fetchFallback = ports.fetchFallback as ReturnType<typeof vi.fn>;

    await expect(
      routeMessage({ type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID }, ports),
    ).resolves.toEqual({ ok: false, reason: 'no-video' });

    expect(fetchFallback).not.toHaveBeenCalled();
  });

  it('does not fall back when the requested video is not the one in the tab', async () => {
    const ports = transcriptPorts({
      content: { ok: false, reason: 'no-captions' },
      state: { ...CONTENT_STATE, videoId: 'otherVideo1' },
    });
    const fetchFallback = ports.fetchFallback as ReturnType<typeof vi.fn>;

    await expect(
      routeMessage({ type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID }, ports),
    ).resolves.toEqual({ ok: false, reason: 'no-captions' });

    expect(fetchFallback).not.toHaveBeenCalled();
  });

  it('does not fall back when the video state cannot be proven', async () => {
    const ports = transcriptPorts({
      content: { ok: false, reason: 'fetch-failed' },
      stateError: true,
    });
    const fetchFallback = ports.fetchFallback as ReturnType<typeof vi.fn>;

    await expect(
      routeMessage({ type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID }, ports),
    ).resolves.toEqual({ ok: false, reason: 'fetch-failed' });

    expect(fetchFallback).not.toHaveBeenCalled();
  });

  it('runs the Android fallback only for a proven matching video', async () => {
    const fallback: TranscriptResult = { ok: false, reason: 'blocked' };
    const ports = transcriptPorts({
      content: { ok: false, reason: 'empty-track' },
    });
    const fetchFallback = vi.fn(async () => fallback);
    ports.fetchFallback = fetchFallback;

    await expect(
      routeMessage({ type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID }, ports),
    ).resolves.toEqual(fallback);

    expect(fetchFallback).toHaveBeenCalledWith(VIDEO_ID, {
      translateTo: undefined,
      preferNativeVi: undefined,
    });
  });

  it('forwards translateTo to the Android fallback', async () => {
    const fallback: TranscriptResult = { ok: true, videoId: VIDEO_ID, title: '', channel: '', durationMs: 0, thumbnailUrl: '', track: 'manual', lang: 'vi', format: 'srv3', segments: [], parserVersion: 2 };
    const ports = transcriptPorts({
      content: { ok: false, reason: 'empty-track' },
    });
    const fetchFallback = vi.fn(async () => fallback);
    ports.fetchFallback = fetchFallback;

    await expect(
      routeMessage(
        { type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID, translateTo: 'vi' },
        ports,
      ),
    ).resolves.toEqual(fallback);

    expect(fetchFallback).toHaveBeenCalledWith(VIDEO_ID, {
      translateTo: 'vi',
      preferNativeVi: undefined,
    });
  });

  it('forwards preferNativeVi to the Android fallback', async () => {
    const fallback: TranscriptResult = { ok: true, videoId: VIDEO_ID, title: '', channel: '', durationMs: 0, thumbnailUrl: '', track: 'manual', lang: 'vi', format: 'srv3', segments: [], parserVersion: 2 };
    const ports = transcriptPorts({
      content: { ok: false, reason: 'empty-track' },
    });
    const fetchFallback = vi.fn(async () => fallback);
    ports.fetchFallback = fetchFallback;

    await expect(
      routeMessage(
        {
          type: 'FETCH_TRANSCRIPT',
          videoId: VIDEO_ID,
          translateTo: 'vi',
          preferNativeVi: true,
        },
        ports,
      ),
    ).resolves.toEqual(fallback);

    expect(fetchFallback).toHaveBeenCalledWith(VIDEO_ID, {
      translateTo: 'vi',
      preferNativeVi: true,
    });
  });

  it('does not fall back when the English track cannot be translated', async () => {
    const ports = transcriptPorts({
      content: { ok: false, reason: 'not-translatable' },
    });
    const fetchFallback = ports.fetchFallback as ReturnType<typeof vi.fn>;

    await expect(
      routeMessage(
        { type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID, translateTo: 'vi' },
        ports,
      ),
    ).resolves.toEqual({ ok: false, reason: 'not-translatable' });

    expect(fetchFallback).not.toHaveBeenCalled();
  });

  it('maps an unavailable content script to content-unavailable without fallback', async () => {
    const ports = createPorts({
      sendToTab: vi.fn(async () => {
        throw new Error('Receiving end does not exist');
      }),
    });
    const fetchFallback = ports.fetchFallback as ReturnType<typeof vi.fn>;

    await expect(
      routeMessage({ type: 'FETCH_TRANSCRIPT', videoId: VIDEO_ID }, ports),
    ).resolves.toEqual({ ok: false, error: 'content-unavailable' });

    expect(fetchFallback).not.toHaveBeenCalled();
  });
});

describe('mic-permission broadcasts', () => {
  it('recognises the mic-page contract so the router can ignore it', () => {
    expect(isMicPermissionMessage({ type: 'MIC_PERMISSION_GRANTED' })).toBe(true);
    expect(
      isMicPermissionMessage({ type: 'MIC_PERMISSION_DENIED', reason: 'denied' }),
    ).toBe(true);
    expect(
      isMicPermissionMessage({ type: 'MIC_PERMISSION_DENIED', reason: 'failed' }),
    ).toBe(true);
    expect(
      isMicPermissionMessage({ type: 'MIC_PERMISSION_DENIED', reason: 'nope' }),
    ).toBe(false);
    expect(isMicPermissionMessage({ type: 'MIC_PERMISSION_DENIED' })).toBe(false);
    expect(isMicPermissionMessage({ type: 'STOP' })).toBe(false);
    expect(isMicPermissionMessage(null)).toBe(false);
  });
});

describe('content-origin events', () => {
  it('ignores LoopEvent shapes from a sender.tab and nothing else', () => {
    expect(
      isLoopEvent({
        type: 'LOOP_PHASE',
        phase: 'playing',
        repeatIndex: 1,
        repeats: 3,
      }),
    ).toBe(true);
    expect(isLoopEvent({ type: 'LOOP_STOPPED', reason: 'hidden' })).toBe(true);
    expect(isLoopEvent({ type: 'VIDEO_CHANGED', videoId: null })).toBe(true);

    expect(isContentEvent(true, { type: 'LOOP_STOPPED', reason: 'hidden' })).toBe(
      true,
    );
    expect(isContentEvent(false, { type: 'LOOP_STOPPED', reason: 'hidden' })).toBe(
      false,
    );
    expect(isContentEvent(true, { type: 'GET_VIDEO_STATE' })).toBe(false);
    expect(isContentEvent(true, { type: 'SOMETHING_ELSE' })).toBe(false);
    expect(isContentEvent(true, { type: 'LOOP_PHASE' })).toBe(false);
  });

  it('routes a command that arrives with sender.tab instead of dropping it', async () => {
    const ports = createPorts({
      sendToTab: vi.fn(async () => CONTENT_STATE),
    });

    expect(isContentEvent(true, { type: 'GET_VIDEO_STATE' })).toBe(false);
    await expect(
      routeMessage({ type: 'GET_VIDEO_STATE' }, ports),
    ).resolves.toEqual({ ...CONTENT_STATE, tabId: TAB_ID });
  });
});
