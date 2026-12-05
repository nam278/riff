import { describe, expect, it, vi } from 'vitest';

import {
  ANDROID_CLIENT_NAME,
  ANDROID_CLIENT_VERSION,
  ANDROID_PLAYER_URL,
  ANDROID_SDK_VERSION,
  PARSER_VERSION,
} from '@/lib/youtube';
import { fetchAndroidTranscript } from '@/lib/background-transcript';

const VIDEO_ID = 'dQw4w9WgXcQ';
const CAPTION_URL = `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=en`;

const SRV3_BODY = [
  '<?xml version="1.0" encoding="utf-8" ?>',
  '<timedtext format="3">',
  '<body>',
  '<p t="0" d="1800">Hello there.</p>',
  '<p t="2000" d="2000">This is a caption test.</p>',
  '</body>',
  '</timedtext>',
].join('');

type PlayerOverrides = {
  playabilityStatus?: unknown;
  videoDetails?: unknown;
  captions?: unknown;
  microformat?: unknown;
};

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function captionResponse(
  body: string,
  contentType = 'text/xml; charset=UTF-8',
  status = 200,
): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': contentType },
  });
}

function androidPlayer(overrides: PlayerOverrides = {}): Record<string, unknown> {
  return {
    playabilityStatus: { status: 'OK' },
    videoDetails: {
      videoId: VIDEO_ID,
      title: 'A talk',
      author: 'A channel',
      lengthSeconds: '598',
      isLiveContent: false,
      thumbnail: {
        thumbnails: [
          { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg' },
          { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' },
        ],
      },
    },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [
          {
            baseUrl: CAPTION_URL,
            languageCode: 'en',
            vssId: '.en',
            name: { simpleText: 'English' },
          },
        ],
      },
    },
    ...overrides,
  };
}

type MockFetchOptions = {
  player?: unknown;
  playerResponse?: Response;
  caption?: Response | (() => Response);
};

function mockFetch(options: MockFetchOptions = {}) {
  return vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input);

    if (url === ANDROID_PLAYER_URL) {
      return options.playerResponse ?? jsonResponse(options.player ?? androidPlayer());
    }

    if (url.includes('/api/timedtext')) {
      const caption = options.caption ?? captionResponse(SRV3_BODY);
      return typeof caption === 'function' ? caption() : caption;
    }

    throw new Error(`unexpected fetch: ${url}`);
  });
}

describe('fetchAndroidTranscript', () => {
  it('returns a parsed srv3 transcript from the ANDROID player response', async () => {
    const fetchMock = mockFetch();

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    if (!result.ok) {
      throw new Error(`expected ok result, got ${result.reason}`);
    }

    expect(result).toMatchObject({
      ok: true,
      videoId: VIDEO_ID,
      title: 'A talk',
      channel: 'A channel',
      durationMs: 598_000,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      track: 'manual',
      lang: 'en',
      format: 'srv3',
      parserVersion: PARSER_VERSION,
    });
    expect(result.segments.length).toBeGreaterThan(0);
    expect(result.segments[0]?.text).toContain('Hello there.');

    const playerCall = fetchMock.mock.calls.find(
      ([url]) => String(url) === ANDROID_PLAYER_URL,
    );
    expect(playerCall).toBeDefined();

    const [, playerInit] = playerCall!;
    expect(playerInit?.method).toBe('POST');
    expect(playerInit?.credentials).toBe('include');
    expect(playerInit?.cache).toBe('no-store');

    const body = JSON.parse(String(playerInit?.body)) as {
      videoId: string;
      context: { client: Record<string, unknown> };
    };
    expect(body.videoId).toBe(VIDEO_ID);
    expect(body.context.client).toMatchObject({
      clientName: 'ANDROID',
      clientVersion: ANDROID_CLIENT_VERSION,
      androidSdkVersion: ANDROID_SDK_VERSION,
      hl: 'en',
      gl: 'US',
    });

    const captionCall = fetchMock.mock.calls.find(
      ([url]) => String(url).includes('/api/timedtext'),
    );
    expect(captionCall).toBeDefined();

    const captionUrl = new URL(String(captionCall![0]));
    expect(captionUrl.searchParams.get('fmt')).toBe('srv3');
    expect(captionUrl.searchParams.get('c')).toBe('WEB');
    expect(captionCall![1]?.credentials).toBe('include');
    expect(captionCall![1]?.cache).toBe('no-store');
  });

  it('replaces an existing fmt/c on the caption baseUrl instead of appending', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                baseUrl: `${CAPTION_URL}&fmt=json3&c=ANDROID`,
                languageCode: 'en',
                vssId: '.en',
              },
            ],
          },
        },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });
    expect(result.ok).toBe(true);

    const captionCall = fetchMock.mock.calls.find(
      ([url]) => String(url).includes('/api/timedtext'),
    );
    const captionUrl = new URL(String(captionCall![0]));
    expect(captionUrl.searchParams.getAll('fmt')).toEqual(['srv3']);
    expect(captionUrl.searchParams.getAll('c')).toEqual(['WEB']);
  });

  it('requests tlang=vi and labels a translated result vi', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                baseUrl: CAPTION_URL,
                languageCode: 'en',
                vssId: '.en',
                isTranslatable: true,
              },
            ],
          },
        },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
      translateTo: 'vi',
    });

    expect(result).toMatchObject({
      ok: true,
      track: 'manual',
      lang: 'vi',
      translated: true,
    });
    const captionCall = fetchMock.mock.calls.find(
      ([url]) => String(url).includes('/api/timedtext'),
    );
    expect(captionCall).toBeDefined();
    const captionUrl = new URL(String(captionCall![0]));
    expect(captionUrl.searchParams.getAll('tlang')).toEqual(['vi']);
    expect(captionUrl.searchParams.get('lang')).toBe('en');
  });

  it('prefers an existing VI track over tlang when asked', async () => {
    const viCaptionUrl = `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=vi`;
    const fetchMock = mockFetch({
      player: androidPlayer({
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                baseUrl: CAPTION_URL,
                languageCode: 'en',
                vssId: '.en',
                isTranslatable: true,
              },
              {
                baseUrl: viCaptionUrl,
                languageCode: 'vi',
                vssId: '.vi',
              },
            ],
          },
        },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
      translateTo: 'vi',
      preferNativeVi: true,
    });

    expect(result).toMatchObject({
      ok: true,
      track: 'manual',
      lang: 'vi',
      translated: false,
    });
    const captionCall = fetchMock.mock.calls.find(
      ([url]) => String(url).includes('/api/timedtext'),
    );
    expect(captionCall).toBeDefined();
    const captionUrl = new URL(String(captionCall![0]));
    expect(captionUrl.searchParams.get('lang')).toBe('vi');
    expect(captionUrl.searchParams.getAll('tlang')).toEqual([]);
  });

  it('falls back to tlang when the preferred VI track is empty', async () => {
    const viCaptionUrl = `https://www.youtube.com/api/timedtext?v=${VIDEO_ID}&lang=vi`;
    const fetchMock = mockFetch({
      player: androidPlayer({
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                baseUrl: CAPTION_URL,
                languageCode: 'en',
                vssId: '.en',
                isTranslatable: true,
              },
              {
                baseUrl: viCaptionUrl,
                languageCode: 'vi',
                vssId: '.vi',
              },
            ],
          },
        },
      }),
      caption: () => captionResponse(SRV3_BODY),
    });
    const nativeFailFetch = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (new URL(url).searchParams.get('lang') === 'vi') {
          return captionResponse('', 'text/xml; charset=UTF-8');
        }
        return fetchMock(input, init);
      },
    );

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: nativeFailFetch,
      timeoutMs: 1000,
      translateTo: 'vi',
      preferNativeVi: true,
    });

    expect(result).toMatchObject({ ok: true, lang: 'vi', translated: true });
    const captionCalls = nativeFailFetch.mock.calls.filter(([url]) =>
      String(url).includes('/api/timedtext'),
    );
    expect(captionCalls).toHaveLength(2);
    const fallbackUrl = new URL(String(captionCalls[1]![0]));
    expect(fallbackUrl.searchParams.get('lang')).toBe('en');
    expect(fallbackUrl.searchParams.getAll('tlang')).toEqual(['vi']);
  });

  it('returns not-translatable without fetching captions', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                baseUrl: CAPTION_URL,
                languageCode: 'en',
                vssId: '.en',
                isTranslatable: false,
              },
            ],
          },
        },
      }),
    });

    await expect(
      fetchAndroidTranscript(VIDEO_ID, {
        fetch: fetchMock,
        timeoutMs: 1000,
        translateTo: 'vi',
      }),
    ).resolves.toEqual({ ok: false, reason: 'not-translatable' });
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).includes('/api/timedtext'),
      ),
    ).toBe(false);
  });

  it('falls back for missing title, channel, length, and thumbnail metadata', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        videoDetails: {
          videoId: VIDEO_ID,
          isLiveContent: false,
        },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    if (!result.ok) {
      throw new Error(`expected ok result, got ${result.reason}`);
    }
    expect(result).toMatchObject({
      title: '',
      channel: '',
      durationMs: 0,
      thumbnailUrl: `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`,
    });
  });

  it('keeps the Android client above the 19.x HTTP 400 cutoff', () => {
    const [major] = ANDROID_CLIENT_VERSION.split('.').map(Number);
    expect(ANDROID_CLIENT_NAME).toBe('ANDROID');
    expect(major).toBeGreaterThanOrEqual(20);
  });

  it('prefers a manual English track over ASR', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                baseUrl: `${CAPTION_URL}&kind=asr`,
                languageCode: 'en',
                kind: 'asr',
                vssId: 'a.en',
              },
              {
                baseUrl: `${CAPTION_URL}-gb`,
                languageCode: 'en-GB',
                vssId: '.en-GB',
                name: { simpleText: 'English (United Kingdom)' },
              },
            ],
          },
        },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    if (!result.ok) {
      throw new Error(`expected ok result, got ${result.reason}`);
    }
    expect(result.track).toBe('manual');
    expect(result.lang).toBe('en-GB');
  });

  it('accepts an ASR-only English track', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                baseUrl: `${CAPTION_URL}&kind=asr`,
                languageCode: 'en',
                kind: 'asr',
                vssId: 'a.en',
              },
            ],
          },
        },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    if (!result.ok) {
      throw new Error(`expected ok result, got ${result.reason}`);
    }
    expect(result.track).toBe('asr');
  });

  it('maps a response without an English track to no-captions', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                baseUrl: 'https://www.youtube.com/api/timedtext?lang=fr',
                languageCode: 'fr',
                vssId: '.fr',
              },
            ],
          },
        },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'no-captions' });
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).includes('/api/timedtext'),
      ),
    ).toBe(false);
  });

  it('never treats an empty 200 caption body as success', async () => {
    const fetchMock = mockFetch({
      caption: captionResponse(''),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'empty-track' });
  });

  it('rejects an HTML body that arrives with HTTP 200', async () => {
    const fetchMock = mockFetch({
      caption: captionResponse('<html><body>consent</body></html>', 'text/html'),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'fetch-failed' });
  });

  it('maps a malformed caption body to parse-failed', async () => {
    const fetchMock = mockFetch({
      caption: captionResponse('not xml or json'),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'parse-failed' });
  });

  it('maps LOGIN_REQUIRED to login-required', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        playabilityStatus: { status: 'LOGIN_REQUIRED' },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'login-required' });
  });

  it('maps live content to live-unsupported', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        videoDetails: {
          videoId: VIDEO_ID,
          title: 'A live stream',
          author: 'A channel',
          isLiveContent: true,
        },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'live-unsupported' });
  });

  it('maps a live-shaped microformat to live-unsupported', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        microformat: {
          playerMicroformatRenderer: {
            liveBroadcastDetails: { isLiveNow: true },
          },
        },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'live-unsupported' });
  });

  it('maps UNPLAYABLE to blocked, not live', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        playabilityStatus: { status: 'UNPLAYABLE' },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'blocked' });
  });

  it('maps ERROR to blocked', async () => {
    const fetchMock = mockFetch({
      player: androidPlayer({
        playabilityStatus: { status: 'ERROR', reason: 'Video unavailable' },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'blocked' });
  });

  it('maps a non-OK player response to fetch-failed', async () => {
    const fetchMock = mockFetch({
      playerResponse: jsonResponse({ error: 'bad request' }, 400),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'fetch-failed' });
  });

  it('maps an unparseable player response to fetch-failed', async () => {
    const fetchMock = mockFetch({
      playerResponse: new Response('<html>blocked</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    });

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: fetchMock,
      timeoutMs: 1000,
    });

    expect(result).toEqual({ ok: false, reason: 'fetch-failed' });
  });

  it('aborts a hanging request and reports fetch-failed', async () => {
    const hangingFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (!signal) {
            reject(new Error('missing abort signal'));
            return;
          }
          if (signal.aborted) {
            reject(new Error('aborted'));
            return;
          }
          signal.addEventListener('abort', () => reject(new Error('aborted')), {
            once: true,
          });
        }),
    );

    const result = await fetchAndroidTranscript(VIDEO_ID, {
      fetch: hangingFetch,
      timeoutMs: 5,
    });

    expect(result).toEqual({ ok: false, reason: 'fetch-failed' });
    expect(hangingFetch).toHaveBeenCalledTimes(1);
  });

  it('uses the injected clock for the abort deadline', async () => {
    vi.useFakeTimers();
    try {
      // First call fixes the deadline at 1_000 + 1_000; the second call sees
      // 1_300, so the abort timer must be 700ms — not the raw timeout.
      const now = vi
        .fn<() => number>()
        .mockReturnValueOnce(1_000)
        .mockReturnValueOnce(1_300);
      const hangingFetch = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            if (!signal) {
              reject(new Error('missing abort signal'));
              return;
            }
            signal.addEventListener('abort', () => reject(new Error('aborted')), {
              once: true,
            });
          }),
      );

      const promise = fetchAndroidTranscript(VIDEO_ID, {
        fetch: hangingFetch,
        now,
        timeoutMs: 1000,
      });
      const signal = hangingFetch.mock.calls[0]?.[1]?.signal;

      await vi.advanceTimersByTimeAsync(699);
      expect(signal?.aborted).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(signal?.aborted).toBe(true);
      await expect(promise).resolves.toEqual({
        ok: false,
        reason: 'fetch-failed',
      });
      expect(now).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
