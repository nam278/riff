import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  PRACTICE_MODE_CAPABILITIES,
  PRACTICE_MODES,
  isPracticeMode,
  type PracticeMode,
} from '@/lib/modes';

type ModeToggleProps = {
  mode: PracticeMode;
  onChange: (mode: PracticeMode) => void;
};

/** Segmented Xem / Luyện / Nghe chép control in the panel header. */
export function ModeToggle({ mode, onChange }: ModeToggleProps) {
  return (
    <ToggleGroup
      aria-label="Chế độ học"
      className="comic-shadow-sm gap-0 rounded-lg border-2 border-foreground bg-card p-0.5"
      onValueChange={(values) => {
        const next = values[0];
        if (isPracticeMode(next)) {
          onChange(next);
        }
      }}
      value={[mode]}
    >
      {PRACTICE_MODES.map((value) => (
        <ToggleGroupItem
          className="h-6 rounded-md px-2 text-[11px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
          key={value}
          value={value}
        >
          {PRACTICE_MODE_CAPABILITIES[value].label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
