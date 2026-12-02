import { describe, expect, it } from 'vitest';

import {
  BTW_QUESTION_MAX_LENGTH,
  BTW_TRANSCRIPT_MAX_CHARS,
  buildBtwMessages,
  btwFailureCopy,
  normalizeBtwAnswer,
  normalizeBtwQuestion,
  parseBtwCommand,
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

describe('/btw messages', () => {
  it('sends only the question when no context is selected', () => {
    const messages = buildBtwMessages({
      question: '  Giải thích "take"  ',
      context: 'none',
      title: 'A video',
      channel: 'A channel',
      activeSegment: segment(),
      segments: [segment()],
    });

    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('tiếng Việt');
    expect(messages[1]).toEqual({
      role: 'user',
      content: 'Giải thích "take"',
    });
    expect(messages[1]?.content).not.toContain('Bối cảnh');
  });

  it('adds the title, channel and current sentence for the riff context', () => {
    const content = buildBtwMessages({
      question: 'Giải thích câu này',
      context: 'riff',
      title: 'Learning English',
      channel: 'Riff Channel',
      activeSegment: segment({
        startMs: 12_500,
        endMs: 18_000,
        text: 'I have been learning.',
      }),
      segments: [segment()],
    })[1]?.content;

    expect(content).toContain('Bối cảnh:');
    expect(content).toContain('Learning English');
    expect(content).toContain('Riff Channel');
    expect(content).toContain('0:12–0:18');
    expect(content).toContain('I have been learning.');
    expect(content).toContain('Câu hỏi: Giải thích câu này');
  });

  it('adds the whole transcript for the video context', () => {
    const content = buildBtwMessages({
      question: 'Tóm tắt',
      context: 'video',
      title: null,
      channel: null,
      activeSegment: null,
      segments: [
        segment({ text: 'First sentence.' }),
        segment({ id: 'seg_4000', startMs: 4_000, text: 'Second sentence.' }),
      ],
    })[1]?.content;

    expect(content).toContain('Toàn bộ transcript:');
    expect(content).toContain('First sentence. Second sentence.');
    expect(content).not.toContain('Transcript đã được rút gọn');
  });

  it('truncates a long transcript at a word boundary and says so', () => {
    const long = Array.from({ length: 4_000 }, (_, index) => `word${index}`).join(
      ' ',
    );
    const content = buildBtwMessages({
      question: 'Tóm tắt',
      context: 'video',
      title: null,
      channel: null,
      activeSegment: null,
      segments: [segment({ text: long })],
    })[1]?.content;

    expect(content).toContain('Transcript đã được rút gọn');
    const transcript = content?.slice(
      content.indexOf('Toàn bộ transcript:') + 'Toàn bộ transcript:'.length,
    );
    const body = transcript?.split(
      '\n[Transcript đã được rút gọn',
    )[0] ?? '';
    expect(body.length).toBeLessThanOrEqual(BTW_TRANSCRIPT_MAX_CHARS);
    expect(body.trimEnd()).not.toMatch(/\s$/);
  });

  it('keeps a usable context when only some metadata exists', () => {
    const content = buildBtwMessages({
      question: 'Có gì trong video?',
      context: 'video',
      title: 'Only title',
      channel: null,
      activeSegment: null,
      segments: [],
    })[1]?.content;

    expect(content).toContain('Only title');
    expect(content).not.toContain('Toàn bộ transcript:');
  });

  it('falls back to the question when the chosen context has no data', () => {
    const messages = buildBtwMessages({
      question: 'Giải thích câu này',
      context: 'riff',
      title: null,
      channel: null,
      activeSegment: null,
      segments: null,
    });

    expect(messages[1]).toEqual({
      role: 'user',
      content: 'Giải thích câu này',
    });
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
