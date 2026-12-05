import { describe, expect, it } from 'vitest';

import {
  AI_TRANSLATION_SYSTEM_PROMPT,
  aiAutoFallbackHint,
  aiTranslationCacheKey,
  aiTranslationFailureCopy,
  buildAiTranslationBatchMessages,
  buildAiTranslationMessages,
  fnv1a,
  normalizeAiTranslation,
  parseAiTranslationBatch,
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
    expect(messages[0]?.content).toContain('chỉ dùng nó làm ngữ cảnh');
    expect(messages[1]).toEqual({
      role: 'user',
      content: 'the quick brown fox',
    });
  });

  it('sends the previous sentence as context without translating it', () => {
    const messages = buildAiTranslationMessages(
      '  It was raining.  ',
      '  We stayed inside.  ',
    );

    expect(messages[1]).toEqual({
      role: 'user',
      content: [
        'Câu trước (chỉ ngữ cảnh, không dịch):',
        'We stayed inside.',
        '',
        'Câu cần dịch:',
        'It was raining.',
      ].join('\n'),
    });
  });

  it('removes an accidental Markdown fence', () => {
    expect(normalizeAiTranslation('  xin chào  ')).toBe('xin chào');
    expect(normalizeAiTranslation('```vi\nxin chào\n```')).toBe('xin chào');
    expect(normalizeAiTranslation('```\n```')).toBe('');
  });
});

describe('AI translation batch prompt and parser', () => {
  const targets = [
    { text: 'It was raining.', context: 'We stayed inside.' },
    { text: 'We left early.', context: 'It was raining.' },
    { text: 'The road was empty.', context: 'We left early.' },
  ];

  it('numbers targets and carries each line’s own context', () => {
    const messages = buildAiTranslationBatchMessages(targets);

    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('Anh–Việt');
    expect(messages[0]?.content).toContain('JSON array gồm 3');
    expect(messages[0]?.content).toContain('không markdown');
    expect(messages[1]?.content).toContain(
      'Câu trước chỉ là ngữ cảnh; chỉ dịch các câu được đánh số.',
    );
    expect(messages[1]?.content).toContain(
      '1.\nNgữ cảnh: We stayed inside.\nCâu cần dịch: It was raining.',
    );
    expect(messages[1]?.content).toContain(
      '2.\nNgữ cảnh: It was raining.\nCâu cần dịch: We left early.',
    );
    expect(messages[1]?.content).not.toContain('full transcript');
  });

  it('omits empty context and trims the target', () => {
    const messages = buildAiTranslationBatchMessages([
      { text: '  Hello.  ', context: '  ' },
    ]);

    expect(messages[1]?.content).toBe(
      'Câu trước chỉ là ngữ cảnh; chỉ dịch các câu được đánh số.\n\n1.\nCâu cần dịch: Hello.',
    );
  });

  it('parses a strict array of non-empty strings', () => {
    expect(parseAiTranslationBatch('["Xin chào.","Tiếp theo."]', 2)).toEqual([
      'Xin chào.',
      'Tiếp theo.',
    ]);
    expect(
      parseAiTranslationBatch('```json\n["Xin chào.","Tiếp theo."]\n```', 2),
    ).toEqual(['Xin chào.', 'Tiếp theo.']);
    expect(
      parseAiTranslationBatch('```\n["Xin chào."]\n```', 1),
    ).toEqual(['Xin chào.']);
  });

  it('rejects prose, wrong count, empty lines, wrong types and bad JSON', () => {
    expect(
      parseAiTranslationBatch('Here: ["Xin chào."]', 1),
    ).toBeNull();
    expect(parseAiTranslationBatch('["Xin chào."]', 2)).toBeNull();
    expect(parseAiTranslationBatch('["Xin chào.",""]', 2)).toBeNull();
    expect(parseAiTranslationBatch('["Xin chào.", 3]', 2)).toBeNull();
    expect(parseAiTranslationBatch('["Xin chào."] trailing', 1)).toBeNull();
    expect(parseAiTranslationBatch('{bad json}', 1)).toBeNull();
    expect(parseAiTranslationBatch('[]', 0)).toBeNull();
    expect(parseAiTranslationBatch('[]', -1)).toBeNull();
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

  it('names the next source when auto falls back', () => {
    const device = aiAutoFallbackHint('not-configured', 'OpenCode Go', 'on-device');
    expect(device).toContain('OpenCode Go');
    expect(device).toContain('trên máy');
    const youtube = aiAutoFallbackHint('network', 'OpenCode Go', 'youtube');
    expect(youtube).toContain('YouTube');
    expect(youtube).toContain('mạng');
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
      context: '',
    });

    expect(key).toBe(
      `opencode-go|deepseek-v4.1-flash|low||${fnv1a('\u0000the quick brown fox')}`,
    );
    expect(
      aiTranslationCacheKey({
        providerId: 'opencode-go',
        modelId: 'deepseek-v4-pro',
        effort: 'low',
        text: 'the quick brown fox',
        context: '',
      }),
    ).not.toBe(key);
    expect(
      aiTranslationCacheKey({
        providerId: 'opencode-go',
        modelId: 'deepseek-v4.1-flash',
        effort: 'high',
        text: 'the quick brown fox',
        context: '',
      }),
    ).not.toBe(key);
    expect(
      aiTranslationCacheKey({
        providerId: 'opencode-go',
        modelId: 'deepseek-v4.1-flash',
        effort: 'low',
        text: 'the quick brown fox',
        context: '',
      }),
    ).toBe(key);
  });

  it('includes the context so the same text can translate differently', () => {
    const base = {
      providerId: 'opencode-go',
      modelId: 'deepseek-v4.1-flash',
      effort: 'low',
      text: 'It was raining.',
    };

    const noContext = aiTranslationCacheKey({ ...base, context: '' });
    const afterSun = aiTranslationCacheKey({
      ...base,
      context: 'The sun came out.',
    });
    const afterIndoor = aiTranslationCacheKey({
      ...base,
      context: 'We stayed inside.',
    });

    expect(afterSun).not.toBe(noContext);
    expect(afterIndoor).not.toBe(noContext);
    expect(afterSun).not.toBe(afterIndoor);
    expect(
      aiTranslationCacheKey({
        ...base,
        context: '  The   sun came out. ',
      }),
    ).toBe(afterSun);
  });

  it('shares results through the panel session cache', () => {
    const key = 'test|session|cache';
    expect(readAiTranslationCache(key)).toBeUndefined();
    writeAiTranslationCache(key, 'xin chào');
    expect(readAiTranslationCache(key)).toBe('xin chào');
  });
});
