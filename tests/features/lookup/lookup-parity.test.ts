import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPanelLookup } from '@/features/lookup/panel-lookup';
import { lookupForPage } from '@/features/lookup/page-lookup-ports';
import {
  LookupGlossError,
  clearLookupCache,
  type LookupResult,
} from '@/lib/lookup';
import type { PageLookupSettings } from '@/lib/lookup-settings';
import type { AiConfig } from '@/features/ai/hooks/useAiConfig';
import { OPENCODE_GO_PROVIDER, manualAiModel } from '@/lib/ai';

const { onDevice, ai } = vi.hoisted(() => ({
  onDevice: { read: vi.fn(), translate: vi.fn() },
  ai: { request: vi.fn() },
}));

vi.mock('@/features/lookup/on-device-gloss', () => ({
  readOnDeviceGloss: onDevice.read,
  translateOnDeviceGloss: onDevice.translate,
}));

vi.mock('@/features/lookup/ai-gloss', () => ({
  requestAiGloss: ai.request,
}));

const SETTINGS: PageLookupSettings = {
  lookupEnabled: true,
  lookupSelection: true,
  lookupDoubleClick: true,
  lookupAutoOpen: false,
  lookupPage: true,
  theme: 'system',
  themeStyle: 'studio',
  translationEnabled: true,
  translationSource: 'auto',
  preferAiOverOnDevice: false,
  aiSignature: 'opencode-go|model|low|key',
};

const MODEL = manualAiModel(OPENCODE_GO_PROVIDER, 'model')!;

const AI_CONFIG: AiConfig = {
  sessionId: 'session',
  providerLabel: OPENCODE_GO_PROVIDER.label,
  revision: 1,
  getRequestConfig: async () => ({
    provider: OPENCODE_GO_PROVIDER,
    model: MODEL,
    effort: '',
    apiKey: 'test-key',
  }),
};

const sendMessage = vi.fn();
const fetchMock = vi.fn();

async function lookupBoth(
  overrides: Partial<PageLookupSettings> = {},
): Promise<{ page: LookupResult; panel: LookupResult }> {
  const settings = { ...SETTINGS, ...overrides };
  const page = await lookupForPage('try', settings);
  clearLookupCache();
  const panel = await createPanelLookup(settings, AI_CONFIG)('try');
  return { page, panel };
}

describe('panel and page lookup parity', () => {
  beforeEach(() => {
    clearLookupCache();
    onDevice.read.mockReset().mockResolvedValue({
      client: {},
      availability: 'available',
    });
    onDevice.translate.mockReset().mockResolvedValue('thử');
    ai.request.mockReset().mockResolvedValue('thử AI');
    fetchMock.mockReset().mockResolvedValue(
      new Response(
        JSON.stringify([{ word: 'try', phonetic: '/traɪ/', meanings: [] }]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    sendMessage.mockReset().mockImplementation(async (message: unknown) => {
      const request = message as { type: string; text: string };
      if (request.type === 'LOOKUP_DICTIONARY') {
        return {
          ok: true,
          dictionary: {
            text: request.text,
            phonetic: '/traɪ/',
            definitions: [],
          },
        };
      }
      if (request.type === 'LOOKUP_AI_GLOSS') {
        try {
          return {
            ok: true,
            translation: await ai.request({ text: request.text }),
          };
        } catch (error) {
          return {
            ok: false,
            error: error instanceof LookupGlossError ? error.kind : 'failed',
          };
        }
      }
      return undefined;
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
  });

  afterEach(() => {
    clearLookupCache();
    vi.unstubAllGlobals();
  });

  it('uses on-device for both paths by default', async () => {
    const { page, panel } = await lookupBoth();

    expect(page).toEqual(panel);
    expect(page.glossSource).toBe('on-device');
    expect(page.translation).toBe('thử');
    expect(ai.request).not.toHaveBeenCalled();
  });

  it('keeps on-device while transcript translation is off', async () => {
    const { page, panel } = await lookupBoth({
      translationEnabled: false,
      translationSource: 'ai',
    });

    expect(page).toEqual(panel);
    expect(page.glossSource).toBe('on-device');
    expect(ai.request).not.toHaveBeenCalled();
  });

  it('uses AI for both paths when the source is explicit AI', async () => {
    const { page, panel } = await lookupBoth({ translationSource: 'ai' });

    expect(page).toEqual(panel);
    expect(page.glossSource).toBe('ai');
    expect(page.translation).toBe('thử AI');
  });

  it('never reuses a no-key fallback after the AI signature changes', async () => {
    ai.request.mockRejectedValue(new LookupGlossError('not-configured'));

    const fallback = await lookupForPage('try', {
      ...SETTINGS,
      translationSource: 'auto',
      preferAiOverOnDevice: true,
      aiSignature: 'no-key',
    });
    expect(fallback.glossSource).toBe('on-device');
    expect(fallback.glossHint).toBe('ai-missing-key');

    ai.request.mockResolvedValue('thử AI');
    const afterKey = await lookupForPage('try', {
      ...SETTINGS,
      translationSource: 'auto',
      preferAiOverOnDevice: true,
      aiSignature: 'key',
    });
    expect(afterKey.glossSource).toBe('ai');
    expect(afterKey.translation).toBe('thử AI');
  });

  it('reports the same AI failure without a silent fallback', async () => {
    ai.request.mockRejectedValue(new LookupGlossError('failed'));

    const { page, panel } = await lookupBoth({ translationSource: 'ai' });

    expect(page).toEqual(panel);
    expect(page.glossSource).toBe('none');
    expect(page.glossHint).toBe('ai-failed');
  });
});
