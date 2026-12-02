import { describe, expect, it } from 'vitest';

import {
  AI_TRANSLATION_SYSTEM_PROMPT,
  aiTranslationCacheKey,
  aiTranslationFailureCopy,
  buildAiTranslationMessages,
  fnv1a,
  normalizeAiTranslation,
  readAiTranslationCache,
  writeAiTranslationCache,
} from '@/features/translation/ai-translation';

describe('AI translation prompt', () => {
  it('sends the EN→VI system instruction and the trimmed riff', () => {
    const messages = buildAiTranslationMessages('  the quick brown fox  ');

    expect(messages).toHaveLength(2);
    expect(messages[0]).toEqual({
      role: 'system',
      content: AI_TRANSLATION_SYSTEM_PROMPT,
    });
    expect(messages[0]?.content).toContain('Anh–Việt');
    expect(messages[0]?.content).toContain('Chỉ trả về bản dịch');
    expect(messages[0]?.content).toContain('Giữ nguyên tên riêng');
    expect(messages[0]?.content).toContain('số liệu');
    expect(messages[0]?.content).toContain('thuật ngữ');
    expect(messages[1]).toEqual({
      role: 'user',
      content: 'the quick brown fox',
    });
  });

  it('removes an accidental Markdown fence', () => {
    expect(normalizeAiTranslation('  xin chào  ')).toBe('xin chào');
    expect(normalizeAiTranslation('```vi\nxin chào\n```')).toBe('xin chào');
    expect(normalizeAiTranslation('```\n```')).toBe('');
  });
});

describe('AI translation failure copy', () => {
  it('points a missing key at Settings', () => {
    expect(aiTranslationFailureCopy('not-configured')).toContain('Cài đặt');
    expect(aiTranslationFailureCopy('not-configured')).toContain('API key');
    expect(aiTranslationFailureCopy('not-configured', 'OpenAI')).toContain(
      'OpenAI',
    );
  });

  it('keeps provider-specific errors actionable', () => {
    expect(aiTranslationFailureCopy('unauthorized')).toContain('API key');
    expect(aiTranslationFailureCopy('rate-limited')).toContain('giới hạn');
    expect(aiTranslationFailureCopy('network')).toContain('mạng');
    expect(aiTranslationFailureCopy('empty')).toContain('rỗng');
  });
});

describe('AI translation cache key', () => {
  it('hashes normalised text with a stable FNV-1a value', () => {
    expect(fnv1a('hello')).toBe('4f9f2cab');
    expect(fnv1a('hello')).toBe(fnv1a('hello'));
    expect(fnv1a('hello')).not.toBe(fnv1a('Hello'));
  });

  it('includes provider, model and effort so configs never mix', () => {
    const key = aiTranslationCacheKey({
      providerId: 'opencode-go',
      modelId: 'deepseek-v4.1-flash',
      effort: 'low',
      text: '  the   quick brown fox ',
    });

    expect(key).toBe(
      `opencode-go|deepseek-v4.1-flash|low|${fnv1a('the quick brown fox')}`,
    );
    expect(
      aiTranslationCacheKey({
        providerId: 'opencode-go',
        modelId: 'deepseek-v4-pro',
        effort: 'low',
        text: 'the quick brown fox',
      }),
    ).not.toBe(key);
    expect(
      aiTranslationCacheKey({
        providerId: 'opencode-go',
        modelId: 'deepseek-v4.1-flash',
        effort: 'high',
        text: 'the quick brown fox',
      }),
    ).not.toBe(key);
    expect(
      aiTranslationCacheKey({
        providerId: 'opencode-go',
        modelId: 'deepseek-v4.1-flash',
        effort: 'low',
        text: 'the quick brown fox',
      }),
    ).toBe(key);
  });

  it('shares results through the panel session cache', () => {
    const key = 'test|session|cache';
    expect(readAiTranslationCache(key)).toBeUndefined();
    writeAiTranslationCache(key, 'xin chào');
    expect(readAiTranslationCache(key)).toBe('xin chào');
  });
});
