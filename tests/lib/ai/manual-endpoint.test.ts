import { describe, expect, it } from 'vitest';

import { normalizeManualBaseUrl } from '@/lib/ai/manual-endpoint';

describe('normalizeManualBaseUrl', () => {
  it('keeps an HTTPS base URL and its path', () => {
    expect(normalizeManualBaseUrl('  https://api.example.com/v1/ ')).toEqual({
      ok: true,
      endpoint: {
        baseUrl: 'https://api.example.com/v1',
        origin: 'https://api.example.com',
        permissionPattern: 'https://api.example.com/*',
      },
    });
  });

  it('strips a pasted /chat/completions endpoint', () => {
    expect(
      normalizeManualBaseUrl('https://api.example.com/v1/chat/completions'),
    ).toMatchObject({
      ok: true,
      endpoint: { baseUrl: 'https://api.example.com/v1' },
    });
  });

  it('allows HTTP on localhost and 127.0.0.1 with a port', () => {
    expect(normalizeManualBaseUrl('http://localhost:1234/v1')).toMatchObject({
      ok: true,
      endpoint: {
        baseUrl: 'http://localhost:1234/v1',
        permissionPattern: 'http://localhost/*',
      },
    });
    expect(normalizeManualBaseUrl('http://127.0.0.1:8080')).toMatchObject({
      ok: true,
      endpoint: {
        baseUrl: 'http://127.0.0.1:8080',
        permissionPattern: 'http://127.0.0.1/*',
      },
    });
  });

  it('rejects insecure remote HTTP', () => {
    expect(normalizeManualBaseUrl('http://api.example.com/v1')).toEqual({
      ok: false,
      reason: 'insecure',
    });
  });

  it('rejects empty, invalid, credentialed and query URLs', () => {
    expect(normalizeManualBaseUrl('   ')).toEqual({
      ok: false,
      reason: 'empty',
    });
    expect(normalizeManualBaseUrl('api.example.com/v1')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(normalizeManualBaseUrl('https://user:pass@api.example.com')).toEqual(
      { ok: false, reason: 'credentials' },
    );
    expect(normalizeManualBaseUrl('https://api.example.com?x=1')).toEqual({
      ok: false,
      reason: 'query',
    });
  });
});
