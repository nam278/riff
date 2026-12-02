/**
 * One-shot `/btw` questions (v1.8).
 *
 * The shared `lib/ai` adapter knows nothing about video or the panel. This
 * module owns the command parser, the context block and the Vietnamese prompt;
 * the dialog only renders state and calls `complete`.
 */

import type { Segment } from '@/lib/messages';
import { formatTimeMs } from '@/lib/format';
import type { AiFailureKind, AiMessage } from '@/lib/ai';

import { aiFailureCopy } from './copy';

export const BTW_QUESTION_MAX_LENGTH = 2_000;
export const BTW_TRANSCRIPT_MAX_CHARS = 12_000;

export type BtwContext = 'none' | 'riff' | 'video';

export const BTW_SYSTEM_PROMPT = [
  'Bạn là trợ lý học tiếng Anh trong Riff.',
  'Trả lời bằng tiếng Việt, ngắn gọn và dễ hiểu.',
  'Khi có bối cảnh video, chỉ dựa vào thông tin trong bối cảnh; nếu thiếu dữ liệu thì nói rõ.',
  'Không bịa nội dung, mốc thời gian hay chi tiết không có trong bối cảnh.',
  'Trình bày bằng văn bản thuần: xuống dòng và gạch đầu dòng đơn giản, không dùng markdown.',
].join(' ');

export type BtwMessageInput = {
  question: string;
  context: BtwContext;
  title: string | null;
  channel: string | null;
  activeSegment: Segment | null;
  segments: Segment[] | null;
};

/** `/btw` and `/btw <question>`; `/btwfoo` is a normal lookup query. */
export function parseBtwCommand(raw: string): { question: string } | null {
  const text = raw.trim();
  if (!/^\/btw$/i.test(text) && !/^\/btw\s+/i.test(text)) {
    return null;
  }
  return {
    question: text
      .replace(/^\/btw\s*/i, '')
      .trim()
      .slice(0, BTW_QUESTION_MAX_LENGTH),
  };
}

export function normalizeBtwQuestion(raw: string): string {
  return raw.trim().slice(0, BTW_QUESTION_MAX_LENGTH);
}

/** Remove an accidental Markdown fence and whitespace; empty answers fail. */
export function normalizeBtwAnswer(raw: string): string | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```$/);
  const answer = (fenced?.[1] ?? trimmed).trim();
  return answer.length > 0 ? answer : null;
}

export function btwFailureCopy(
  kind: AiFailureKind,
  providerLabel: string = 'AI',
): string {
  if (kind === 'not-configured') {
    return `Chưa có API key ${providerLabel}. Mở Cài đặt → AI để thêm key.`;
  }
  return aiFailureCopy(kind, providerLabel);
}

function transcriptFor(segments: Segment[]): {
  text: string;
  truncated: boolean;
} {
  const full = segments
    .map((segment) => segment.text.trim())
    .filter((text) => text.length > 0)
    .join(' ');
  if (full.length <= BTW_TRANSCRIPT_MAX_CHARS) {
    return { text: full, truncated: false };
  }

  const slice = full.slice(0, BTW_TRANSCRIPT_MAX_CHARS);
  const lastSpace = slice.lastIndexOf(' ');
  // Prefer a word boundary unless that would throw away most of the budget.
  const cut =
    lastSpace > BTW_TRANSCRIPT_MAX_CHARS * 0.8
      ? slice.slice(0, lastSpace)
      : slice;
  return { text: cut.trimEnd(), truncated: true };
}

/** Build the two-message request: shared system prompt + context/question. */
export function buildBtwMessages(input: BtwMessageInput): AiMessage[] {
  const question = normalizeBtwQuestion(input.question);
  const contextLines: string[] = [];

  if (input.context !== 'none') {
    if (input.title !== null && input.title.trim().length > 0) {
      contextLines.push(`Tiêu đề video: ${input.title.trim()}`);
    }
    if (input.channel !== null && input.channel.trim().length > 0) {
      contextLines.push(`Kênh: ${input.channel.trim()}`);
    }
  }

  if (
    input.context === 'riff' &&
    input.activeSegment !== null &&
    input.activeSegment.text.trim().length > 0
  ) {
    const segment = input.activeSegment;
    contextLines.push(
      `Câu đang học (${formatTimeMs(segment.startMs)}–${formatTimeMs(
        segment.endMs,
      )}): "${segment.text.trim()}"`,
    );
  }

  if (input.context === 'video' && input.segments !== null) {
    const transcript = transcriptFor(input.segments);
    if (transcript.text.length > 0) {
      contextLines.push('Toàn bộ transcript:', transcript.text);
      if (transcript.truncated) {
        contextLines.push(
          '[Transcript đã được rút gọn vì quá dài; chỉ dùng phần trên.]',
        );
      }
    }
  }

  const userContent =
    contextLines.length > 0
      ? `Bối cảnh:\n${contextLines.join('\n')}\n\nCâu hỏi: ${question}`
      : question;

  return [
    { role: 'system', content: BTW_SYSTEM_PROMPT },
    { role: 'user', content: userContent },
  ];
}
