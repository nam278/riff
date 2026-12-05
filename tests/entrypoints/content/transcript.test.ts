import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createTranscriptResult,
  fetchTranscript,
  type TranscriptDeps,
} from '@/entrypoints/content/transcript';
import { PARSER_VERSION } from '@/lib/youtube';
import {
  PLAYER_RELAY_REQUEST_SOURCE,
  PLAYER_RELAY_REQUEST_TYPE,
  PLAYER_RELAY_RESPONSE_SOURCE,
  PLAYER_RELAY_RESPONSE_TYPE,
  createPlayerDataReply,
  createPlayerDataRequest,
  readPlayerDataReply,
  readPlayerDataRequest,
  type PlayerData,
} from '@/lib/player-relay';
import {
  canReusePlayerLiveCache,
  hasAdStateClass,
  pickLargestVisibleVideo,
  type VideoLayoutCandidate,
} from '@/lib/youtube-dom';

const PLAYER_DATA: PlayerData = {
  videoId: 'dQw4w9WgXcQ',
  isLive: false,
  metadata: {
    title: 'A talk',
    channel: 'A channel',
    durationMs: 598_000,
    thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  },
  tracks: [
    {
      baseUrl: 'https://www.youtube.com/api/timedtext?v=dQw4w9WgXcQ&lang=en',
      languageCode: 'en',
      vssId: '.en',
      name: { simpleText: 'English' },
    },
  ],
  playabilityStatus: { status: 'OK' },
};

describe('player relay requests', () => {
  it('round-trips the content → MAIN request envelope', () => {
    const request = createPlayerDataRequest('riff-1');

    expect(request).toEqual({
      source: PLAYER_RELAY_REQUEST_SOURCE,
      type: PLAYER_RELAY_REQUEST_TYPE,
      requestId: 'riff-1',
    });
    expect(readPlayerDataRequest(request)).toEqual({ requestId: 'riff-1' });
  });

  it('rejects a request from another source or type', () => {
    expect(
      readPlayerDataRequest({
        source: PLAYER_RELAY_RESPONSE_SOURCE,
        type: PLAYER_RELAY_REQUEST_TYPE,
        requestId: 'riff-1',
      }),
    ).toBeNull();
    expect(
      readPlayerDataRequest({
        source: PLAYER_RELAY_REQUEST_SOURCE,
        type: PLAYER_RELAY_RESPONSE_TYPE,
        requestId: 'riff-1',
      }),
    ).toBeNull();
    expect(readPlayerDataRequest(null)).toBeNull();
  });
});

describe('player relay replies', () => {
  it('round-trips normalized player data with the request id', () => {
    const reply = createPlayerDataReply(PLAYER_DATA, 'riff-1');

    expect(reply).toMatchObject({
      source: PLAYER_RELAY_RESPONSE_SOURCE,
      type: PLAYER_RELAY_RESPONSE_TYPE,
      requestId: 'riff-1',
    });
    expect(readPlayerDataReply(reply)).toEqual(PLAYER_DATA);
  });

  it('omits the request id when the request had none', () => {
    const reply = createPlayerDataReply(PLAYER_DATA, null);

    expect(reply).not.toHaveProperty('requestId');
    expect(readPlayerDataReply(reply)).toEqual(PLAYER_DATA);
  });

  it('relays live state, including finite-DVR streams', () => {
    const reply = createPlayerDataReply({ ...PLAYER_DATA, isLive: true }, 'riff-1');

    expect(readPlayerDataReply(reply)).toMatchObject({ isLive: true });
  });

  it('treats a missing or malformed isLive flag as not live', () => {
    const reply = createPlayerDataReply(PLAYER_DATA, 'riff-1');

    expect(readPlayerDataReply({ ...reply, isLive: 'yes' })).toMatchObject({
      isLive: false,
    });
    const { isLive: _isLive, ...withoutFlag } = reply;
    expect(readPlayerDataReply(withoutFlag)).toMatchObject({ isLive: false });
  });

  it('rejects a reply with the wrong source or type', () => {
    const reply = createPlayerDataReply(PLAYER_DATA, 'riff-1');

    expect(
      readPlayerDataReply({ ...reply, source: PLAYER_RELAY_REQUEST_SOURCE }),
    ).toBeNull();
    expect(
      readPlayerDataReply({ ...reply, type: PLAYER_RELAY_REQUEST_TYPE }),
    ).toBeNull();
  });

  it('rejects a reply without player metadata', () => {
    expect(
      readPlayerDataReply({
        source: PLAYER_RELAY_RESPONSE_SOURCE,
        type: PLAYER_RELAY_RESPONSE_TYPE,
        videoId: null,
      }),
    ).toBeNull();
  });

  it('drops malformed caption tracks instead of failing the reply', () => {
    const parsed = readPlayerDataReply({
      source: PLAYER_RELAY_RESPONSE_SOURCE,
      type: PLAYER_RELAY_RESPONSE_TYPE,
      ...PLAYER_DATA,
      tracks: [
        PLAYER_DATA.tracks[0],
        { baseUrl: '', languageCode: 'en' },
        { baseUrl: 'https://www.youtube.com/api/timedtext?v=1&lang=en' },
        null,
      ],
    });

    expect(parsed?.tracks).toEqual([PLAYER_DATA.tracks[0]]);
  });
});

describe('player video selection', () => {
  const layout = (overrides: Partial<VideoLayoutCandidate<string>> = {}) => ({
    video: 'v',
    width: 1280,
    height: 720,
    intersectsViewport: true,
    display: 'block',
    visibility: 'visible',
    ...overrides,
  });

  it('picks the largest visible video', () => {
    const result = pickLargestVisibleVideo([
      layout({ video: 'preview', width: 320, height: 180 }),
      layout({ video: 'main', width: 1280, height: 720 }),
      layout({ video: 'miniplayer', width: 400, height: 225 }),
    ]);

    expect(result?.video).toBe('main');
  });

  it('ignores zero-sized, hidden, and offscreen candidates', () => {
    const result = pickLargestVisibleVideo([
      layout({ video: 'zero', width: 0, height: 0 }),
      layout({ video: 'display-none', display: 'none' }),
      layout({ video: 'visibility-hidden', visibility: 'hidden' }),
      layout({ video: 'offscreen', intersectsViewport: false }),
      layout({ video: 'visible', width: 640, height: 360 }),
    ]);

    expect(result?.video).toBe('visible');
  });

  it('returns null when no candidate is visible', () => {
    expect(pickLargestVisibleVideo([])).toBeNull();
    expect(
      pickLargestVisibleVideo([
        layout({ width: 0, height: 0 }),
        layout({ intersectsViewport: false }),
      ]),
    ).toBeNull();
  });
});

describe('ad state classes', () => {
  it('recognizes the two documented ad classes', () => {
    expect(hasAdStateClass(['ad-showing', 'ytp-large-width-mode'])).toBe(true);
    expect(hasAdStateClass(['ad-interrupting'])).toBe(true);
  });

  it('does not treat unrelated player classes as an ad', () => {
    expect(hasAdStateClass(['playing-mode', 'ytp-autohide'])).toBe(false);
    expect(hasAdStateClass([])).toBe(false);
  });
});

describe('transcript result contract', () => {
  it('carries the chosen track language and the parsed caption data', () => {
    const result = createTranscriptResult({
      videoId: 'dQw4w9WgXcQ',
      title: 'A talk',
      channel: 'A channel',
      durationMs: 598_000,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      selection: {
        kind: 'manual',
        track: {
          baseUrl: 'https://www.youtube.com/api/timedtext?v=dQw4w9WgXcQ&lang=en-GB',
          languageCode: 'en-GB',
        },
      },
      parsed: {
        ok: true,
        format: 'srv3',
        cues: [],
        segments: [
          { id: 'seg_1000', startMs: 1000, endMs: 4000, text: 'Hello there.' },
        ],
      },
    });

    expect(result).toEqual({
      ok: true,
      videoId: 'dQw4w9WgXcQ',
      title: 'A talk',
      channel: 'A channel',
      durationMs: 598_000,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      track: 'manual',
      lang: 'en-GB',
      translated: false,
      format: 'srv3',
      segments: [
        { id: 'seg_1000', startMs: 1000, endMs: 4000, text: 'Hello there.' },
      ],
      parserVersion: PARSER_VERSION,
    });
  });

  it('labels translated captions vi while keeping the source track kind', () => {
    const result = createTranscriptResult({
      videoId: 'dQw4w9WgXcQ',
      title: 'A talk',
      channel: 'A channel',
      durationMs: 598_000,
      thumbnailUrl: '',
      selection: {
        kind: 'asr',
        track: {
          baseUrl: 'https://www.youtube.com/api/timedtext?v=dQw4w9WgXcQ&lang=en',
          languageCode: 'en',
          isTranslatable: true,
        },
      },
      parsed: {
        ok: true,
        format: 'srv3',
        cues: [],
        segments: [
          { id: 'seg_1000', startMs: 1000, endMs: 4000, text: 'Xin chào.' },
        ],
      },
      lang: 'vi',
    });

    expect(result).toMatchObject({
      track: 'asr',
      lang: 'vi',
      translated: false,
    });
  });
});


describe('fetchTranscript translated captions', () => {
  const VIDEO_ID = 'dQw4w9WgXcQ';
  const TRANSLATED_SRV3 = [
    '<?xml version="1.0" encoding="utf-8" ?>',
    '<timedtext format="3">',
    '<body>',
    '<p t="0" d="2000">Xin chào.</p>',
    '<p t="2000" d="2000">Rất vui gặp bạn.</p>',
    '</body>',
    '</timedtext>',
  ].join('');

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function deps(player: PlayerData): TranscriptDeps {
    return {
      findVideo: () => ({ duration: 598 } as HTMLVideoElement),
      requestPlayerData: async () => player,
      readCurrentVideoId: () => VIDEO_ID,
      getDocumentTitle: () => 'A talk - YouTube',
    };
  }

  function playerWith(translatable: boolean): PlayerData {
    return {
      ...PLAYER_DATA,
      tracks: [
        {
          baseUrl: `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=en&pot=abc`,
          languageCode: 'en',
          vssId: '.en',
          isTranslatable: translatable,
        },
      ],
    };
  }

  it('fetches with tlang=vi and labels the result vi', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      new Response(TRANSLATED_SRV3, {
        status: 200,
        headers: { 'content-type': 'text/xml' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchTranscript(VIDEO_ID, deps(playerWith(true)), {
      translateTo: 'vi',
    });

    expect(result).toMatchObject({
      ok: true,
      lang: 'vi',
      track: 'manual',
      translated: true,
    });
    if (!result.ok) {
      throw new Error(`expected translated result, got ${result.reason}`);
    }
    expect(result.segments[0]?.text).toContain('Xin chào');

    const [url] = fetchMock.mock.calls[0]!;
    const captionUrl = new URL(String(url));
    expect(captionUrl.searchParams.get('lang')).toBe('en');
    expect(captionUrl.searchParams.getAll('tlang')).toEqual(['vi']);
  });

  it('returns not-translatable before fetching captions', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchTranscript(VIDEO_ID, deps(playerWith(false)), {
        translateTo: 'vi',
      }),
    ).resolves.toEqual({ ok: false, reason: 'not-translatable' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses an existing Vietnamese track before tlang when preferred', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      new Response(TRANSLATED_SRV3, {
        status: 200,
        headers: { 'content-type': 'text/xml' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const player: PlayerData = {
      ...PLAYER_DATA,
      tracks: [
        {
          baseUrl: `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=en&pot=en`,
          languageCode: 'en',
          vssId: '.en',
          isTranslatable: true,
        },
        {
          baseUrl: `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=vi&pot=vi`,
          languageCode: 'vi',
          vssId: '.vi',
        },
      ],
    };

    const result = await fetchTranscript(VIDEO_ID, deps(player), {
      translateTo: 'vi',
      preferNativeVi: true,
    });

    expect(result).toMatchObject({ ok: true, lang: 'vi', track: 'manual' });
    const [url] = fetchMock.mock.calls[0]!;
    const captionUrl = new URL(String(url));
    expect(captionUrl.searchParams.get('lang')).toBe('vi');
    expect(captionUrl.searchParams.getAll('tlang')).toEqual([]);
  });

  it('falls back to tlang when the preferred Vietnamese track fails', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      return url.searchParams.get('lang') === 'vi'
        ? new Response('', {
            status: 200,
            headers: { 'content-type': 'text/xml' },
          })
        : new Response(TRANSLATED_SRV3, {
            status: 200,
            headers: { 'content-type': 'text/xml' },
          });
    });
    vi.stubGlobal('fetch', fetchMock);
    const player: PlayerData = {
      ...PLAYER_DATA,
      tracks: [
        {
          baseUrl: `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=en&pot=en`,
          languageCode: 'en',
          vssId: '.en',
          isTranslatable: true,
        },
        {
          baseUrl: `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=vi&pot=vi`,
          languageCode: 'vi',
          vssId: '.vi',
        },
      ],
    };

    const result = await fetchTranscript(VIDEO_ID, deps(player), {
      translateTo: 'vi',
      preferNativeVi: true,
    });

    expect(result).toMatchObject({ ok: true, lang: 'vi' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const fallbackUrl = new URL(String(fetchMock.mock.calls[1]![0]));
    expect(fallbackUrl.searchParams.get('lang')).toBe('en');
    expect(fallbackUrl.searchParams.getAll('tlang')).toEqual(['vi']);
  });

  it('keeps the native VI track when the English track is not translatable', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      new Response(TRANSLATED_SRV3, {
        status: 200,
        headers: { 'content-type': 'text/xml' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const player: PlayerData = {
      ...PLAYER_DATA,
      tracks: [
        {
          baseUrl: `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=en&pot=en`,
          languageCode: 'en',
          vssId: '.en',
          isTranslatable: false,
        },
        {
          baseUrl: `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=vi&pot=vi`,
          languageCode: 'vi',
          vssId: '.vi',
        },
      ],
    };

    const result = await fetchTranscript(VIDEO_ID, deps(player), {
      translateTo: 'vi',
      preferNativeVi: true,
    });

    expect(result).toMatchObject({ ok: true, lang: 'vi' });
    const [url] = fetchMock.mock.calls[0]!;
    expect(new URL(String(url)).searchParams.get('lang')).toBe('vi');
  });
});

describe('fetchTranscript SPA races', () => {
  const VIDEO_ID = 'dQw4w9WgXcQ';

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function deps(overrides: Partial<TranscriptDeps> = {}): TranscriptDeps {
    return {
      findVideo: () => ({ duration: 598, paused: false } as HTMLVideoElement),
      requestPlayerData: async () => PLAYER_DATA,
      readCurrentVideoId: () => VIDEO_ID,
      getDocumentTitle: () => 'A talk - YouTube',
      ...overrides,
    };
  }

  function startFakeClock(): void {
    vi.useFakeTimers();
    vi.stubGlobal('window', { setTimeout, clearTimeout });
  }

  it('reports a missing player as a transient failure', async () => {
    await expect(
      fetchTranscript(VIDEO_ID, deps({ findVideo: () => null })),
    ).resolves.toEqual({ ok: false, reason: 'fetch-failed' });
  });

  it('does not claim no-captions while the player relay is silent', async () => {
    startFakeClock();
    const result = fetchTranscript(
      VIDEO_ID,
      deps({ requestPlayerData: async () => null }),
    );
    await vi.advanceTimersByTimeAsync(5_100);
    await expect(result).resolves.toEqual({
      ok: false,
      reason: 'fetch-failed',
    });
  });

  it('does not claim no-captions for another video still in the player', async () => {
    startFakeClock();
    const result = fetchTranscript(
      VIDEO_ID,
      deps({
        requestPlayerData: async () => ({
          ...PLAYER_DATA,
          videoId: 'oldVideo123',
        }),
      }),
    );
    await vi.advanceTimersByTimeAsync(5_100);
    await expect(result).resolves.toEqual({
      ok: false,
      reason: 'fetch-failed',
    });
  });

  it('still answers no-captions for the right video without English', async () => {
    startFakeClock();
    const result = fetchTranscript(
      VIDEO_ID,
      deps({
        requestPlayerData: async () => ({ ...PLAYER_DATA, tracks: [] }),
      }),
    );
    await vi.advanceTimersByTimeAsync(5_100);
    await expect(result).resolves.toEqual({
      ok: false,
      reason: 'no-captions',
    });
  });
});

describe('player live cache', () => {
  const cache = (isLive: boolean, checkedAt: number) => ({
    videoId: 'live-1',
    isLive,
    checkedAt,
  });

  it('keeps a negative result for the same video', () => {
    expect(canReusePlayerLiveCache(cache(false, 0), 'live-1', 60_000)).toBe(true);
  });

  it('re-asks MAIN after the positive TTL so an ended stream recovers', () => {
    expect(canReusePlayerLiveCache(cache(true, 10_000), 'live-1', 14_999)).toBe(true);
    expect(canReusePlayerLiveCache(cache(true, 10_000), 'live-1', 15_000)).toBe(false);
  });

  it('never reuses a cache for another video', () => {
    expect(canReusePlayerLiveCache(cache(true, 10_000), 'live-2', 10_500)).toBe(false);
    expect(canReusePlayerLiveCache(null, 'live-1', 10_500)).toBe(false);
  });
});
