/**
 * Header progress projection. Luyện shows practice progress, Nghe chép owns
 * its session counts (checked + revealed), and Xem has no strip because it is
 * not a practice mode.
 */

export type HeaderProgress = {
  value: number;
  total: number;
  /** Short label in front of the counts. */
  label: string;
  ariaLabel: string;
  icon: 'captions' | 'headphones';
};

export function headerProgress(input: {
  drill: boolean;
  dictation: boolean;
  practiced: number;
  riffCount: number;
  attempted: number;
  total: number;
}): HeaderProgress | null {
  if (input.dictation) {
    return progressRow({
      value: input.attempted,
      total: input.total,
      label: 'Đã chép',
      icon: 'headphones',
    });
  }
  if (!input.drill) {
    return null;
  }
  return progressRow({
    value: input.practiced,
    total: input.riffCount,
    label: 'Đã luyện',
    icon: 'captions',
  });
}

function progressRow(input: Omit<HeaderProgress, 'ariaLabel'>): HeaderProgress {
  return {
    ...input,
    // Derive the accessible name so visible and spoken copy cannot drift.
    ariaLabel: `${input.label} ${input.value} trên ${input.total} câu`,
  };
}
