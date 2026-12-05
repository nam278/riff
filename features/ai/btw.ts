/**
 * `/btw` chat prompt and context helpers (v1.8).
 *
 * The shared `lib/ai` adapter knows nothing about video or the panel. This
 * module owns the command parser, the context block, the history window and
 * the Vietnamese prompt. The chat hook owns the request lifecycle.
 */

import type { Segment } from '@/lib/messages';
import { formatTimeMs } from '@/lib/format';
import type { AiFailureKind, AiMessage } from '@/lib/ai';

import { aiFailureCopy } from './copy';

export const BTW_QUESTION_MAX_LENGTH = 2_000;
export const BTW_SYSTEM_PROMPT_MAX_LENGTH = 4_000;
export const BTW_TRANSCRIPT_MAX_CHARS = 12_000;
/** Longest conversation window kept for the next request (12 turns). */
export const BTW_HISTORY_MAX_MESSAGES = 24;

export type BtwContext = 'none' | 'riff' | 'video';

export type BtwHistoryMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export const BTW_SYSTEM_PROMPT = [
  'Bạn là trợ lý học tiếng Anh trong Riff.',
  'Trả lời bằng tiếng Việt, ngắn gọn và dễ hiểu.',
  'Khi có bối cảnh video, chỉ dựa vào thông tin trong bối cảnh; nếu thiếu dữ liệu thì nói rõ.',
  'Không bịa nội dung, mốc thời gian hay chi tiết không có trong bối cảnh.',
  'Trình bày bằng văn bản thuần: xuống dòng và gạch đầu dòng đơn giản, không dùng markdown.',
].join(' ');

/** A blank custom prompt keeps the built-in guardrails. */
export function resolveBtwSystemPrompt(custom: string): string {
  const trimmed = custom.trim().slice(0, BTW_SYSTEM_PROMPT_MAX_LENGTH);
  return trimmed.length > 0 ? trimmed : BTW_SYSTEM_PROMPT;
}

export type BtwContextInput = {
  context: BtwContext;
  title: string | null;
  channel: string | null;
  activeSegment: Segment | null;
  segments: Segment[] | null;
};

export type BtwMessageInput = {
  question: string;
  history?: readonly BtwHistoryMessage[];
  /** Built once when the conversation starts; reused for every turn. */
  contextBlock?: string | null;
  /** Custom prompt; empty/blank uses `BTW_SYSTEM_PROMPT`. */
  systemPrompt?: string;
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
    return `Chưa cấu hình ${providerLabel}. Thêm API key hoặc nhập Base URL + Model ID trong Cài đặt → AI.`;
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

/**
 * One stable context message for the whole conversation. Built from the
 * sentence/transcript snapshot the learner chose when starting the chat, then
 * reused for every turn instead of resending the visible question text.
 */
export function buildBtwContextBlock(
  input: BtwContextInput,
): string | null {
  if (input.context === 'none') {
    return null;
  }

  const lines: string[] = [];
  if (input.title !== null && input.title.trim().length > 0) {
    lines.push(`Tiêu đề video: ${input.title.trim()}`);
  }
  if (input.channel !== null && input.channel.trim().length > 0) {
    lines.push(`Kênh: ${input.channel.trim()}`);
  }

  if (
    input.context === 'riff' &&
    input.activeSegment !== null &&
    input.activeSegment.text.trim().length > 0
  ) {
    const segment = input.activeSegment;
    lines.push(
      `Câu đang học (${formatTimeMs(segment.startMs)}–${formatTimeMs(
        segment.endMs,
      )}): "${segment.text.trim()}"`,
    );
  }

  if (input.context === 'video' && input.segments !== null) {
    const transcript = transcriptFor(input.segments);
    if (transcript.text.length > 0) {
      lines.push('Toàn bộ transcript:', transcript.text);
      if (transcript.truncated) {
        lines.push(
          '[Transcript đã được rút gọn vì quá dài; chỉ dùng phần trên.]',
        );
      }
    }
  }

  if (lines.length === 0) {
    return null;
  }
  return `Bối cảnh video:\n${lines.join('\n')}`;
}

/** Build one request: system prompt + optional fixed context + chat history. */
export function buildBtwMessages(input: BtwMessageInput): AiMessage[] {
  const messages: AiMessage[] = [
    {
      role: 'system',
      content: resolveBtwSystemPrompt(input.systemPrompt ?? ''),
    },
  ];

  const contextBlock = input.contextBlock?.trim() ?? '';
  if (contextBlock.length > 0) {
    messages.push({ role: 'system', content: contextBlock });
  }

  for (const message of input.history ?? []) {
    messages.push({ role: message.role, content: message.content });
  }

  messages.push({
    role: 'user',
    content: normalizeBtwQuestion(input.question),
  });
  return messages;
}

/** Keep the most recent turns; the context block is sent separately. */
export function trimBtwHistory<T extends BtwHistoryMessage>(
  history: readonly T[],
  max: number = BTW_HISTORY_MAX_MESSAGES,
): T[] {
  if (history.length <= max) {
    return [...history];
  }
  return history.slice(history.length - max);
}
