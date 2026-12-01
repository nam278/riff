/**
 * Per-riff listening cues (design spec §12.1, drill flow §1.5).
 *
 * One cue per riff, chosen from plain text without a dictionary or NLP:
 *   ending  — the last word ends in /s/, /z/, /t/, or /d/ by spelling
 *   stress  — some word has three or more syllables (vowel-group heuristic)
 *   linking — a consonant-to-vowel word boundary or a common linking pair
 *
 * Priority is ending > stress > linking. For Vietnamese learners, final
 * consonants are the most frequent, most concrete target (they are often
 * dropped); word stress is next because it points at one word; linking is
 * the most context-dependent and stays a fallback so the drill shows only
 * one actionable cue.
 *
 * Spelling is the only signal: this deliberately does not claim IPA. Silent
 * letters and vowel-initial spellings with a consonant sound ("hour") are
 * not modelled.
 */

export type CueKind = 'ending' | 'stress' | 'linking';

export type Cue = {
  kind: CueKind;
  /** The last word, the stress word, or the linked pair, lowercased. */
  target: string;
};

export const CUE_PRIORITY: readonly CueKind[] = [
  'ending',
  'stress',
  'linking',
];

const WORD_PATTERN = /[a-z0-9]+(?:'[a-z0-9]+)*/g;
const ENDING_SPELLING = /[sztd]$/;
const CONSONANT_END = /[bcdfghjklmnpqrstvwxyz]$/;
const SILENT_E_END = /[^aeiouy]e$/;
const VOWEL_START = /^[aeiou]/;

/**
 * High-frequency words whose spelling over-counts vowel groups. Kept tiny on
 * purpose: these are learner-facing traps found in tests, not a
 * pronunciation dictionary. Compounds of "every" (for example
 * "everywhere") are still approximated by the vowel heuristic.
 */
const SYLLABLE_OVERRIDES: Readonly<Record<string, number>> = {
  every: 2,
  something: 2,
};

/**
 * Pairs where spelling hides the link: a vowel letter (or a glide) behaves
 * like a consonant before the next vowel. Kept small and explicit.
 */
const COMMON_LINKING_PAIRS = new Set([
  'be a',
  'do it',
  'do you',
  'go in',
  'go on',
  'go out',
  'see it',
  'they are',
  'too often',
  'we are',
  'you are',
]);

function tokenize(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .match(WORD_PATTERN) ?? []
  );
}

function endingCue(words: string[]): Cue | null {
  const last = words.at(-1);
  return last && ENDING_SPELLING.test(last)
    ? { kind: 'ending', target: last }
    : null;
}

/**
 * Vowel groups approximate syllables. Silent final -e and -ed are removed;
 * consonant + -le stays syllabic ("table", "people"). This is a heuristic,
 * not a pronunciation dictionary.
 */
function countSyllables(word: string): number {
  const cleaned = word.replace(/'/g, '');
  const override = SYLLABLE_OVERRIDES[cleaned];
  if (override !== undefined) {
    return override;
  }

  let count = cleaned.match(/[aeiou]+/g)?.length ?? 0;

  if (count === 0 && cleaned.includes('y')) {
    count = 1;
  }
  if (/[^aeiou]y$/.test(cleaned)) {
    count += 1;
  }
  if (
    count > 1 &&
    cleaned.endsWith('e') &&
    !/[aeiou]e$/.test(cleaned) &&
    !/[^aeiou]le$/.test(cleaned)
  ) {
    count -= 1;
  }
  if (count > 1 && cleaned.endsWith('ed') && !/[td]ed$/.test(cleaned)) {
    count -= 1;
  }

  return Math.max(1, count);
}

function stressCue(words: string[]): Cue | null {
  let best: { word: string; syllables: number } | null = null;

  for (const word of words) {
    const syllables = countSyllables(word);
    if (syllables >= 3 && (!best || syllables > best.syllables)) {
      best = { word, syllables };
    }
  }

  return best ? { kind: 'stress', target: best.word } : null;
}

function isConsonantEnding(word: string): boolean {
  return CONSONANT_END.test(word) || SILENT_E_END.test(word);
}

function linkingCue(words: string[]): Cue | null {
  for (let index = 0; index < words.length - 1; index += 1) {
    const left = words[index];
    const right = words[index + 1];
    if (!left || !right) {
      continue;
    }

    const pair = `${left} ${right}`;
    if (
      (isConsonantEnding(left) && VOWEL_START.test(right)) ||
      COMMON_LINKING_PAIRS.has(pair)
    ) {
      return { kind: 'linking', target: pair };
    }
  }

  return null;
}

const CUE_DETECTORS: Readonly<
  Record<CueKind, (words: string[]) => Cue | null>
> = {
  ending: endingCue,
  stress: stressCue,
  linking: linkingCue,
};

/**
 * Returns the single strongest cue for a riff, or null when no heuristic
 * applies. Empty or punctuation-only text yields null. `CUE_PRIORITY` drives
 * the lookup order; callers may pass another order for experiments or tests.
 */
export function cueForText(
  text: string,
  priority: readonly CueKind[] = CUE_PRIORITY,
): Cue | null {
  const words = tokenize(text);
  if (words.length === 0) {
    return null;
  }

  for (const kind of priority) {
    const cue = CUE_DETECTORS[kind](words);
    if (cue) {
      return cue;
    }
  }

  return null;
}

export const CUE_TAG_LABELS: Record<CueKind, string> = {
  ending: 'Đuôi',
  stress: 'Trọng âm',
  linking: 'Nối',
};

/** Short, actionable listening prompt for the detected cue. */
export function cueHint(cue: Cue | null): string | null {
  if (!cue) {
    return null;
  }
  switch (cue.kind) {
    case 'ending':
      return `Nghe kỹ đuôi của “${cue.target}”.`;
    case 'stress':
      return `Nghe kỹ trọng âm ở “${cue.target}”.`;
    case 'linking':
      return `Nghe kỹ chỗ nối “${cue.target}”.`;
  }
}

/** Session-only reason tags shape the retry hint; nothing is persisted. */
export function retryFocusHint(kinds: CueKind[]): string {
  if (kinds.length === 0) {
    return 'Chọn điểm muốn nghe lại, rồi bấm Luyện lại.';
  }
  return `Luyện lại tập trung: ${kinds
    .map((kind) => CUE_TAG_LABELS[kind])
    .join(', ')}.`;
}
