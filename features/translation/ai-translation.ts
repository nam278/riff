/**
 * AI translation prompt and pure helpers (ticket #34).
 *
 * The shared `lib/ai` adapter knows nothing about translation; this layer owns
 * the EN→VI instruction, output cleanup and the cache key used by the visible
 * rows and the persistent cache.
 */

import { aiFailureCopy } from '@/features/ai/copy';
import type { AiFailureKind, AiMessage } from '@/lib/ai';

export const AI_TRANSLATION_SYSTEM_PROMPT = [
  'Bạn là người dịch Anh–Việt cho người học tiếng Anh.',
  'Dịch câu người dùng gửi sang tiếng Việt tự nhiên, giữ nguyên ý và sắc thái.',
  'Chỉ trả về bản dịch tiếng Việt. Không giải thích, không thêm nhãn, không lặp lại câu tiếng Anh, không dùng markdown.',
].join(' ');

export function buildAiTranslationMessages(text: string): AiMessage[] {
  return [
    { role: 'system', content: AI_TRANSLATION_SYSTEM_PROMPT },
    { role: 'user', content: text.trim() },
  ];
}

/** Remove an accidental Markdown fence and surrounding whitespace. */
export function normalizeAiTranslation(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```$/);
  return (fenced?.[1] ?? trimmed).trim();
}

export function aiTranslationFailureCopy(kind: AiFailureKind): string {
  if (kind === 'not-configured') {
    return 'Chưa có API key OpenCode. Mở Cài đặt → AI để thêm key.';
  }
  return aiFailureCopy(kind);
}

function normalizeCacheText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** FNV-1a 32-bit, hex padded; enough to keep cache keys small. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Cache identity: provider, model, effort and the normalised English text.
 * Changing any part avoids mixing translations from different configs.
 */
export function aiTranslationCacheKey(input: {
  providerId: string;
  modelId: string;
  effort: string;
  text: string;
}): string {
  return [
    input.providerId,
    input.modelId,
    input.effort,
    fnv1a(normalizeCacheText(input.text)),
  ].join('|');
}

/** Panel-session cache shared by the active riff and the visible rows. */
const aiSessionCache = new Map<string, string>();

export function readAiTranslationCache(key: string): string | undefined {
  return aiSessionCache.get(key);
}

export function writeAiTranslationCache(key: string, text: string): void {
  aiSessionCache.set(key, text);
}
