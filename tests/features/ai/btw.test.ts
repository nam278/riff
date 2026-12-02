import { describe, expect, it } from 'vitest';

import {
  BTW_HISTORY_MAX_MESSAGES,
  BTW_QUESTION_MAX_LENGTH,
  BTW_SYSTEM_PROMPT,
  BTW_SYSTEM_PROMPT_MAX_LENGTH,
  BTW_TRANSCRIPT_MAX_CHARS,
  buildBtwContextBlock,
  buildBtwMessages,
  btwFailureCopy,
  normalizeBtwAnswer,
  normalizeBtwQuestion,
  parseBtwCommand,
  resolveBtwSystemPrompt,
  trimBtwHistory,
} from '@/features/ai/btw';
import type { Segment } from '@/lib/messages';

function segment(overrides: Partial<Segment> = {}): Segment {
  return {
    id: 'seg_0',
    startMs: 0,
    endMs: 4_000,
    text: 'Hello world.',
    ...overrides,
  };
}

describe('/btw command', () => {
  it('accepts the bare command and a question, case-insensitively', () => {
    expect(parseBtwCommand('/btw')).toEqual({ question: '' });
    expect(parseBtwCommand('  /BTW   tóm tắt video  ')).toEqual({
      question: 'tóm tắt video',
    });
    expect(parseBtwCommand('/btw\nxin chào')).toEqual({ question: 'xin chào' });
  });

  it('rejects near-misses so normal lookup still works', () => {
    expect(parseBtwCommand('btw tóm tắt')).toBeNull();
    expect(parseBtwCommand('/btwfoo')).toBeNull();
    expect(parseBtwCommand('/btwsomething')).toBeNull();
    expect(parseBtwCommand('hello /btw')).toBeNull();
  });

  it('caps the seeded question at the dialog limit', () => {
    const question = parseBtwCommand(
      `/btw ${'a'.repeat(BTW_QUESTION_MAX_LENGTH + 50)}`,
    )?.question;
    expect(question).toHaveLength(BTW_QUESTION_MAX_LENGTH);
    expect(normalizeBtwQuestion('  x  ')).toBe('x');
  });
});

describe('/btw context block', () => {
  it('sends no context block when the learner chooses none', () => {
    expect(
      buildBtwContextBlock({
        context: 'none',
        title: 'A video',
        channel: 'A channel',
        activeSegment: segment(),
        segments: [segment()],
      }),
    ).toBeNull();
  });

  it('adds the title, channel and current sentence for the riff context', () => {
    const content = buildBtwContextBlock({
      context: 'riff',
      title: 'Learning English',
      channel: 'Riff Channel',
      activeSegment: segment({
        startMs: 12_500,
        endMs: 18_000,
        text: 'I have been learning.',
      }),
      segments: [segment()],
    });

    expect(content).toContain('Bối cảnh video:');
    expect(content).toContain('Learning English');
    expect(content).toContain('Riff Channel');
    expect(content).toContain('0:12–0:18');
    expect(content).toContain('I have been learning.');
    expect(content).not.toContain('Toàn bộ transcript:');
  });

  it('adds the whole transcript for the video context', () => {
    const content = buildBtwContextBlock({
      context: 'video',
      title: null,
      channel: null,
      activeSegment: null,
      segments: [
        segment({ text: 'First sentence.' }),
        segment({ id: 'seg_4000', startMs: 4_000, text: 'Second sentence.' }),
      ],
    });

    expect(content).toContain('Toàn bộ transcript:');
    expect(content).toContain('First sentence. Second sentence.');
    expect(content).not.toContain('Transcript đã được rút gọn');
  });

  it('truncates a long transcript at a word boundary and says so', () => {
    const long = Array.from({ length: 4_000 }, (_, index) => `word${index}`).join(
      ' ',
    );
    const content = buildBtwContextBlock({
      context: 'video',
      title: null,
      channel: null,
      activeSegment: null,
      segments: [segment({ text: long })],
    });

    expect(content).toContain('Transcript đã được rút gọn');
    const marker = 'Toàn bộ transcript:';
    const transcript =
      content?.slice(content.indexOf(marker) + marker.length) ?? '';
    const body = transcript.split('\n[Transcript đã được rút gọn')[0] ?? '';
    expect(body.length).toBeLessThanOrEqual(BTW_TRANSCRIPT_MAX_CHARS);
    expect(body.trimEnd()).not.toMatch(/\s$/);
  });

  it('keeps usable metadata when the chosen source has no transcript', () => {
    const content = buildBtwContextBlock({
      context: 'video',
      title: 'Only title',
      channel: null,
      activeSegment: null,
      segments: [],
    });

    expect(content).toContain('Only title');
    expect(content).not.toContain('Toàn bộ transcript:');
  });

  it('returns null when the chosen context has no data at all', () => {
    expect(
      buildBtwContextBlock({
        context: 'riff',
        title: null,
        channel: null,
        activeSegment: null,
        segments: null,
      }),
    ).toBeNull();
  });
});

describe('/btw system prompt', () => {
  it('uses the built-in prompt for an empty or blank custom value', () => {
    expect(resolveBtwSystemPrompt('')).toBe(BTW_SYSTEM_PROMPT);
    expect(resolveBtwSystemPrompt('   \n  ')).toBe(BTW_SYSTEM_PROMPT);
    expect(BTW_SYSTEM_PROMPT).toContain('tiếng Việt');
  });

  it('trims and caps a custom prompt', () => {
    expect(resolveBtwSystemPrompt('  Chỉ trả lời bằng tiếng Anh.  ')).toBe(
      'Chỉ trả lời bằng tiếng Anh.',
    );
    expect(
      resolveBtwSystemPrompt('a'.repeat(BTW_SYSTEM_PROMPT_MAX_LENGTH + 10)),
    ).toHaveLength(BTW_SYSTEM_PROMPT_MAX_LENGTH);
  });
});

describe('/btw messages', () => {
  it('sends only the system prompt and question without a context block', () => {
    const messages = buildBtwMessages({
      question: '  Giải thích "take"  ',
      contextBlock: null,
    });

    expect(messages).toHaveLength(2);
    expect(messages[0]).toEqual({
      role: 'system',
      content: BTW_SYSTEM_PROMPT,
    });
    expect(messages[1]).toEqual({
      role: 'user',
      content: 'Giải thích "take"',
    });
  });

  it('replaces the first system message with a custom prompt', () => {
    const messages = buildBtwMessages({
      question: 'Explain this sentence.',
      systemPrompt: '  Answer in English only.  ',
    });

    expect(messages[0]).toEqual({
      role: 'system',
      content: 'Answer in English only.',
    });
    expect(messages[1]?.content).toBe('Explain this sentence.');
  });

  it('falls back to the built-in prompt when the custom value is blank', () => {
    const messages = buildBtwMessages({
      question: 'Giải thích',
      systemPrompt: '   ',
    });

    expect(messages[0]?.content).toBe(BTW_SYSTEM_PROMPT);
  });

  it('reuses one context block and appends the history before the new question', () => {
    const messages = buildBtwMessages({
      question: 'Ý chính thứ hai là gì?',
      contextBlock: 'Bối cảnh video:\nTiêu đề video: A video',
      history: [
        { role: 'user', content: 'Tóm tắt video này' },
        { role: 'assistant', content: 'Video nói về việc học tiếng Anh.' },
      ],
    });

    expect(messages).toHaveLength(5);
    expect(messages[0]?.role).toBe('system');
    expect(messages[1]).toEqual({
      role: 'system',
      content: 'Bối cảnh video:\nTiêu đề video: A video',
    });
    expect(messages[2]).toEqual({
      role: 'user',
      content: 'Tóm tắt video này',
    });
    expect(messages[3]?.role).toBe('assistant');
    expect(messages[4]).toEqual({
      role: 'user',
      content: 'Ý chính thứ hai là gì?',
    });
  });

  it('keeps only the recent turns in the request window', () => {
    const history = Array.from({ length: BTW_HISTORY_MAX_MESSAGES + 6 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `message ${i}`,
    }));

    const trimmed = trimBtwHistory(history);
    expect(trimmed).toHaveLength(BTW_HISTORY_MAX_MESSAGES);
    expect(trimmed[0]?.content).toBe('message 6');
    expect(trimmed.at(-1)?.content).toBe(
      `message ${BTW_HISTORY_MAX_MESSAGES + 5}`,
    );
    expect(trimBtwHistory(history.slice(0, 2))).toEqual(history.slice(0, 2));
  });
});

describe('/btw answer cleanup', () => {
  it('trims plain answers and unwraps an accidental Markdown fence', () => {
    expect(normalizeBtwAnswer('  Xin chào  ')).toBe('Xin chào');
    expect(normalizeBtwAnswer('```text\nXin chào\n```')).toBe('Xin chào');
    expect(normalizeBtwAnswer('   ')).toBeNull();
    expect(normalizeBtwAnswer('```\n```')).toBeNull();
  });
});

describe('/btw failure copy', () => {
  it('points missing keys at Settings and reuses the shared failure copy', () => {
    expect(btwFailureCopy('not-configured')).toContain('Cài đặt');
    expect(btwFailureCopy('not-configured')).toContain('API key');
    expect(btwFailureCopy('network')).toContain('mạng');
  });
});
