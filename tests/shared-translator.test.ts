import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The shared client lives in module scope, so this file stubs the global
 * before importing the module. Vitest isolates test files, so the singleton
 * starts empty here even when another suite already imported translation.ts.
 */
describe('sharedTranslatorClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('returns one client for the card and the riff list', async () => {
    vi.stubGlobal('Translator', {
      availability: vi.fn(async () => 'available' as const),
      create: vi.fn(async () => ({
        translate: async (text: string) => `vi:${text}`,
      })),
    });

    const { sharedTranslatorClient } = await import('../lib/translation');
    const first = sharedTranslatorClient();
    const second = sharedTranslatorClient();

    expect(first).not.toBeNull();
    expect(first).toBe(second);
  });
});
