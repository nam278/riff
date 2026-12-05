import { describe, expect, it, vi } from 'vitest';

import {
  AiError,
  MANUAL_AI_PROVIDER,
  OPENCODE_GO_PROVIDER,
  aiFailureKind,
  buildAiChatRequest,
  complete,
  extractAiText,
  extractAiUsage,
  getUsage,
  isAiFailureKind,
  listModels,
  manualAiModel,
  parseAiModels,
  pickDefaultEffort,
  pickDefaultModel,
  resolveAiEffort,
  resolveAiModel,
  type AiFetch,
  type AiModel,
} from '@/lib/ai';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function modelPayload() {
  return {
    object: 'list',
    data: [
      {
        id: 'deepseek-v4.1-flash',
        name: 'DeepSeek V4.1 Flash',
        type: 'chat',
        modalities: { output: ['text'] },
        capabilities: {
          reasoning: {
            supported: true,
            effort: ['low', 'low', 'high', 'max'],
          },
        },
        api: {
          'chat-completions': {
            base_url: 'https://opencode.ai/inference/go/openai/v1',
          },
        },
        cost: {
          text: {
            input: { price: 0.15 },
            output: { price: 0.6 },
          },
        },
      },
      {
        id: 'embedding-model',
        name: 'Embedding',
        type: 'embedding',
        modalities: { output: ['vector'] },
      },
      {
        id: 'fallback-model',
        name: 'Fallback',
        type: 'chat',
        modalities: { output: ['text'] },
      },
      {
        id: 'image-model',
        name: 'Image only',
        type: 'chat',
        modalities: { output: ['image'] },
      },
      {
        id: 'untyped-model',
        name: 'Untyped',
      },
    ],
  };
}

function model(overrides: Partial<AiModel> = {}): AiModel {
  return {
    id: 'deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    providerId: 'opencode-go',
    efforts: ['low', 'high', 'max'],
    baseUrl: 'https://opencode.ai/inference/go/openai/v1',
    inputPrice: 0.15,
    outputPrice: 0.6,
    ...overrides,
  };
}

describe('failure helpers', () => {
  it('normalises adapter errors and recognises known kinds', () => {
    expect(aiFailureKind(new AiError('unauthorized'))).toBe('unauthorized');
    expect(aiFailureKind(new Error('boom'))).toBe('failed');
    expect(isAiFailureKind('empty')).toBe(true);
    expect(isAiFailureKind('not-a-kind')).toBe(false);
    expect(isAiFailureKind(null)).toBe(false);
  });
});

describe('parseAiModels', () => {
  it('keeps chat text models and reads efforts, base URL and prices', () => {
    const models = parseAiModels(OPENCODE_GO_PROVIDER, modelPayload());

    expect(models).toHaveLength(2);
    expect(models[0]).toEqual({
      id: 'deepseek-v4.1-flash',
      name: 'DeepSeek V4.1 Flash',
      providerId: 'opencode-go',
      efforts: ['none', 'low', 'high', 'max'],
      baseUrl: 'https://opencode.ai/inference/go/openai/v1',
      inputPrice: 0.15,
      outputPrice: 0.6,
    });
    expect(models[1]).toMatchObject({
      id: 'fallback-model',
      efforts: [],
      baseUrl: OPENCODE_GO_PROVIDER.chatBaseUrl,
      inputPrice: null,
      outputPrice: null,
    });
  });

  it('returns an empty list for a malformed catalog', () => {
    expect(parseAiModels(OPENCODE_GO_PROVIDER, null)).toEqual([]);
    expect(parseAiModels(OPENCODE_GO_PROVIDER, { data: 'nope' })).toEqual([]);
  });

  it('dedupes efforts and reads numeric prices', () => {
    const models = parseAiModels(OPENCODE_GO_PROVIDER, {
      data: [
        {
          id: 'numeric-price',
          type: 'chat',
          capabilities: { reasoning: { effort: ['low', 'low', 'max'] } },
          cost: { text: { input: 0.2, output: 0.7 } },
        },
      ],
    });

    expect(models[0]?.efforts).toEqual(['low', 'max']);
    expect(models[0]?.inputPrice).toBe(0.2);
    expect(models[0]?.outputPrice).toBe(0.7);
  });

  it('adds the off effort only to models known to accept it', () => {
    const models = parseAiModels(OPENCODE_GO_PROVIDER, {
      data: [
        {
          id: 'deepseek-v4-pro',
          type: 'chat',
          capabilities: { reasoning: { effort: ['high', 'max'] } },
        },
        {
          id: 'other-model',
          type: 'chat',
          capabilities: { reasoning: { effort: ['low', 'high'] } },
        },
      ],
    });

    expect(models[0]?.efforts).toEqual(['none', 'high', 'max']);
    expect(models[1]?.efforts).toEqual(['low', 'high']);
  });
});

describe('model defaults', () => {
  it('prefers DeepSeek Flash and its low effort', () => {
    const models = parseAiModels(OPENCODE_GO_PROVIDER, modelPayload());
    const picked = pickDefaultModel(models);

    expect(picked?.id).toBe('deepseek-v4.1-flash');
    expect(pickDefaultEffort(picked)).toBe('low');
    expect(pickDefaultEffort(null)).toBe('');
    expect(pickDefaultEffort(model({ efforts: ['high'] }))).toBe('high');
  });

  it('never falls back to the off level when a model has no low', () => {
    const models = parseAiModels(OPENCODE_GO_PROVIDER, {
      data: [
        {
          id: 'deepseek-v4-pro',
          type: 'chat',
          capabilities: { reasoning: { effort: ['high', 'max'] } },
        },
      ],
    });

    expect(models[0]?.efforts).toEqual(['none', 'high', 'max']);
    expect(pickDefaultEffort(models[0] ?? null)).toBe('high');
    expect(pickDefaultEffort(model({ efforts: ['none', 'high'] }))).toBe('high');
    expect(pickDefaultEffort(model({ efforts: ['none'] }))).toBe('none');
  });

  it('falls back to the first chat model', () => {
    const fallback = model({ id: 'another', efforts: ['high'] });
    expect(pickDefaultModel([fallback])).toEqual(fallback);
    expect(pickDefaultModel([])).toBeNull();
  });

  it('resolves configured, manual and default models with a supported effort', () => {
    const catalog = model({ id: 'catalog', efforts: ['low', 'high'] });

    expect(resolveAiModel(OPENCODE_GO_PROVIDER, [catalog], 'catalog')).toEqual(
      catalog,
    );
    expect(
      resolveAiModel(OPENCODE_GO_PROVIDER, [catalog], 'typed')?.id,
    ).toBe('typed');
    expect(resolveAiModel(OPENCODE_GO_PROVIDER, [catalog], '  ')?.id).toBe(
      'deepseek-v4.1-flash',
    );
    expect(resolveAiEffort(catalog, 'high')).toBe('high');
    expect(resolveAiEffort(catalog, 'none')).toBe('');
  });

  it('builds a manual model with the provider fallback URL', () => {
    expect(manualAiModel(OPENCODE_GO_PROVIDER, '  custom-model  ')).toEqual({
      id: 'custom-model',
      name: 'custom-model',
      providerId: 'opencode-go',
      efforts: [],
      baseUrl: OPENCODE_GO_PROVIDER.chatBaseUrl,
      inputPrice: null,
      outputPrice: null,
    });
    expect(manualAiModel(OPENCODE_GO_PROVIDER, '   ')).toBeNull();
  });
});

describe('buildAiChatRequest', () => {
  it('appends the chat path and only sends a supported effort', () => {
    const request = buildAiChatRequest({
      model: model({ baseUrl: 'https://example.test/v1/' }),
      effort: 'low',
      messages: [{ role: 'user', content: 'hello' }],
    });

    expect(request.url).toBe('https://example.test/v1/chat/completions');
    expect(request.body).toMatchObject({
      model: 'deepseek-v4.1-flash',
      messages: [{ role: 'user', content: 'hello' }],
      stream: false,
      reasoning_effort: 'low',
    });

    const unsupported = buildAiChatRequest({
      model: model(),
      effort: 'xhigh',
      messages: [{ role: 'user', content: 'hello' }],
    });
    expect(unsupported.body).not.toHaveProperty('reasoning_effort');

    const off = buildAiChatRequest({
      model: model({ efforts: ['none', 'low'] }),
      effort: 'none',
      messages: [{ role: 'user', content: 'hello' }],
    });
    expect(off.body.reasoning_effort).toBe('none');
  });
});

describe('complete', () => {
  it('posts an OpenAI-compatible request and returns text and usage', async () => {
    const fetchMock = vi.fn<AiFetch>().mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: '  xin chào  ' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
    );

    const result = await complete(
      OPENCODE_GO_PROVIDER,
      {
        apiKey: '  sk-test  ',
        model: model(),
        effort: 'low',
        messages: [{ role: 'user', content: 'hello' }],
      },
      fetchMock,
    );

    expect(result).toEqual({
      text: 'xin chào',
      model: 'deepseek-v4.1-flash',
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      'https://opencode.ai/inference/go/openai/v1/chat/completions',
    );
    expect(init).toMatchObject({
      method: 'POST',
      headers: expect.objectContaining({
        Authorization: 'Bearer sk-test',
        'Content-Type': 'application/json',
        'x-opencode-session': expect.any(String),
      }),
    });
    expect(
      (init?.headers as Record<string, string>)['x-opencode-session']?.length,
    ).toBeGreaterThan(0);
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'deepseek-v4.1-flash',
      messages: [{ role: 'user', content: 'hello' }],
      stream: false,
      reasoning_effort: 'low',
    });
  });

  it('allows an empty key for a manual provider and omits Authorization', async () => {
    const fetchMock = vi.fn<AiFetch>().mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: 'xin chào' } }] }),
    );
    const provider = {
      ...MANUAL_AI_PROVIDER,
      chatBaseUrl: 'https://api.example.com/v1',
    };
    const manual = manualAiModel(provider, 'local-model')!;

    await complete(
      provider,
      {
        apiKey: '',
        model: manual,
        messages: [{ role: 'user', content: 'hello' }],
      },
      fetchMock,
    );

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://api.example.com/v1/chat/completions');
    expect(init?.headers).not.toHaveProperty('Authorization');
    expect(JSON.parse(String(init?.body))).not.toHaveProperty(
      'reasoning_effort',
    );
  });

  it('sends a Bearer key for a manual provider when one is configured', async () => {
    const fetchMock = vi.fn<AiFetch>().mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: 'ok' } }] }),
    );
    const provider = {
      ...MANUAL_AI_PROVIDER,
      chatBaseUrl: 'http://localhost:1234/v1',
    };

    await complete(
      provider,
      {
        apiKey: ' local-key ',
        model: manualAiModel(provider, 'local-model')!,
        messages: [{ role: 'user', content: 'hello' }],
      },
      fetchMock,
    );

    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer local-key',
    });
  });

  it('uses a caller-provided routing session', async () => {
    const fetchMock = vi.fn<AiFetch>().mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: 'ok' } }] }),
    );

    await complete(
      OPENCODE_GO_PROVIDER,
      {
        apiKey: 'key',
        model: model(),
        messages: [{ role: 'user', content: 'hello' }],
        sessionId: '  riff-session  ',
      },
      fetchMock,
    );

    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(
      (init?.headers as Record<string, string>)['x-opencode-session'],
    ).toBe('riff-session');
  });

  it('rejects a missing key without calling the provider', async () => {
    const fetchMock = vi.fn<AiFetch>();

    await expect(
      complete(
        OPENCODE_GO_PROVIDER,
        {
          apiKey: '   ',
          model: model(),
          messages: [{ role: 'user', content: 'hello' }],
        },
        fetchMock,
      ),
    ).rejects.toMatchObject({ kind: 'not-configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps statuses, empty output and network failures', async () => {
    const failing = (status: number) =>
      vi.fn<AiFetch>().mockResolvedValue(jsonResponse({}, status));

    await expect(
      complete(
        OPENCODE_GO_PROVIDER,
        {
          apiKey: 'key',
          model: model(),
          messages: [{ role: 'user', content: 'hello' }],
        },
        failing(401),
      ),
    ).rejects.toMatchObject({ kind: 'unauthorized', status: 401 });

    await expect(
      complete(
        OPENCODE_GO_PROVIDER,
        {
          apiKey: 'key',
          model: model(),
          messages: [{ role: 'user', content: 'hello' }],
        },
        failing(403),
      ),
    ).rejects.toMatchObject({ kind: 'forbidden', status: 403 });

    await expect(
      complete(
        OPENCODE_GO_PROVIDER,
        {
          apiKey: 'key',
          model: model(),
          messages: [{ role: 'user', content: 'hello' }],
        },
        failing(429),
      ),
    ).rejects.toMatchObject({ kind: 'rate-limited' });

    await expect(
      complete(
        OPENCODE_GO_PROVIDER,
        {
          apiKey: 'key',
          model: model(),
          messages: [{ role: 'user', content: 'hello' }],
        },
        failing(503),
      ),
    ).rejects.toMatchObject({ kind: 'server' });

    await expect(
      complete(
        OPENCODE_GO_PROVIDER,
        {
          apiKey: 'key',
          model: model(),
          messages: [{ role: 'user', content: 'hello' }],
        },
        vi.fn<AiFetch>().mockResolvedValue(
          jsonResponse({ choices: [{ message: { content: '   ' } }] }),
        ),
      ),
    ).rejects.toMatchObject({ kind: 'empty' });

    await expect(
      complete(
        OPENCODE_GO_PROVIDER,
        {
          apiKey: 'key',
          model: model(),
          messages: [{ role: 'user', content: 'hello' }],
        },
        vi.fn<AiFetch>().mockRejectedValue(new Error('offline')),
      ),
    ).rejects.toMatchObject({ kind: 'network' });
  });

  it('lets abort errors pass through untouched', async () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';

    await expect(
      complete(
        OPENCODE_GO_PROVIDER,
        {
          apiKey: 'key',
          model: model(),
          messages: [{ role: 'user', content: 'hello' }],
        },
        vi.fn<AiFetch>().mockRejectedValue(abort),
      ),
    ).rejects.toBe(abort);

    const bodyAbort = new Response(null, { status: 200 });
    bodyAbort.json = async () => {
      throw abort;
    };
    await expect(
      complete(
        OPENCODE_GO_PROVIDER,
        {
          apiKey: 'key',
          model: model(),
          messages: [{ role: 'user', content: 'hello' }],
        },
        vi.fn<AiFetch>().mockResolvedValue(bodyAbort),
      ),
    ).rejects.toBe(abort);
  });
});

describe('response parsing', () => {
  it('reads string and array content and ignores empty usage', () => {
    expect(
      extractAiText({
        choices: [{ message: { content: '  hello  ' } }],
      }),
    ).toBe('hello');
    expect(
      extractAiText({
        choices: [
          {
            message: {
              content: [{ text: 'xin ' }, { text: 'chào' }],
            },
          },
        ],
      }),
    ).toBe('xin chào');
    expect(extractAiText({ choices: [] })).toBeNull();
    expect(extractAiText(null)).toBeNull();

    expect(
      extractAiUsage({ usage: { input_tokens: 4, output_tokens: 2 } }),
    ).toEqual({ inputTokens: 4, outputTokens: 2, totalTokens: 6 });
    expect(extractAiUsage({ usage: {} })).toBeNull();
    expect(extractAiUsage(null)).toBeNull();
  });
});

describe('listModels and getUsage', () => {
  it('loads the catalog without requiring the key', async () => {
    const fetchMock = vi
      .fn<AiFetch>()
      .mockResolvedValue(jsonResponse(modelPayload()));

    const models = await listModels(OPENCODE_GO_PROVIDER, fetchMock);

    expect(models).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledWith(
      OPENCODE_GO_PROVIDER.modelsUrl,
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });

  it('maps a catalog failure', async () => {
    await expect(
      listModels(
        OPENCODE_GO_PROVIDER,
        vi.fn<AiFetch>().mockResolvedValue(jsonResponse({}, 500)),
      ),
    ).rejects.toMatchObject({ kind: 'server' });
  });

  it('reads the Go usage meters with the key', async () => {
    const fetchMock = vi.fn<AiFetch>().mockResolvedValue(
      jsonResponse({
        usage: {
          rolling: {
            status: 'ok',
            percent: 30,
            resetsAt: '2026-11-21T15:00:00.000Z',
          },
          weekly: {
            status: 'rate-limited',
            percent: 100,
            resetsAt: '2026-11-23T00:00:00.000Z',
          },
        },
      }),
    );

    const usage = await getUsage(OPENCODE_GO_PROVIDER, ' sk ', fetchMock);

    expect(usage).toEqual({
      rolling: {
        status: 'ok',
        percent: 30,
        resetsAt: '2026-11-21T15:00:00.000Z',
      },
      weekly: {
        status: 'rate-limited',
        percent: 100,
        resetsAt: '2026-11-23T00:00:00.000Z',
      },
      monthly: null,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      OPENCODE_GO_PROVIDER.usageUrl,
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer sk',
        }),
      }),
    );
  });

  it('requires a key for usage and maps provider errors', async () => {
    await expect(
      getUsage(OPENCODE_GO_PROVIDER, '  ', vi.fn<AiFetch>()),
    ).rejects.toBeInstanceOf(AiError);

    await expect(
      getUsage(
        OPENCODE_GO_PROVIDER,
        'key',
        vi.fn<AiFetch>().mockResolvedValue(jsonResponse({}, 401)),
      ),
    ).rejects.toMatchObject({ kind: 'unauthorized' });
  });

  it('skips usage for a provider without a usage endpoint', async () => {
    const fetchMock = vi.fn<AiFetch>();
    const provider = {
      ...OPENCODE_GO_PROVIDER,
      usageUrl: undefined,
    };

    await expect(getUsage(provider, 'key', fetchMock)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
