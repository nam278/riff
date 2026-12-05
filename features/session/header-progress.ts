/**
 * Header progress projection. The strip means different things per mode:
 * Xem/Luyện show practice progress, while Nghe chép owns its session counts
 * (checked + revealed) and never reuses the practice metric.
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
  dictation: boolean;
  practiced: number;
  riffCount: number;
  attempted: number;
  total: number;
}): HeaderProgress {
  if (input.dictation) {
    return {
      value: input.attempted,
      total: input.total,
      label: 'Đã chép',
      ariaLabel: `Đã chép ${input.attempted} trên ${input.total} câu`,
      icon: 'headphones',
    };
  }
  return {
    value: input.practiced,
    total: input.riffCount,
    label: 'Đã luyện',
    ariaLabel: `Đã luyện ${input.practiced} trên ${input.riffCount} câu`,
    icon: 'captions',
  };
}
