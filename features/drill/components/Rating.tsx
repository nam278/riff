import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export type RatingValue = 'good' | 'again';

type RatingProps = {
  value?: RatingValue | null;
  disabled?: boolean;
  className?: string;
  onChange?: (value: RatingValue) => void;
};

/**
 * Đạt = move on, Chưa = practise again. Not a pronunciation score: it is
 * enabled only after the learner has heard the A/B/A pair.
 */
export function Rating({
  value = null,
  disabled = false,
  className,
  onChange,
}: RatingProps) {
  const group = (
    <ToggleGroup
      aria-label="Đánh giá riff: Đạt hoặc Chưa"
      className={cn(disabled && 'opacity-70', className)}
      disabled={disabled}
      onValueChange={(next) => {
        const rating = next[0];
        if (rating === 'good' || rating === 'again') {
          onChange?.(rating);
        }
      }}
      value={value ? [value] : []}
      variant="outline"
    >
      <ToggleGroupItem
        aria-label="Đạt — chuyển câu tiếp"
        className="h-8 border-2 border-foreground px-2 text-[11px] font-black"
        disabled={disabled}
        value="good"
      >
        Đạt
      </ToggleGroupItem>
      <ToggleGroupItem
        aria-label="Chưa — luyện lại câu này"
        className="h-8 border-2 border-foreground px-2 text-[11px] font-black"
        disabled={disabled}
        value="again"
      >
        Chưa
      </ToggleGroupItem>
    </ToggleGroup>
  );

  if (!disabled) {
    return group;
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label="Đánh giá riff — nghe cặp A/B/A trước"
            className="inline-flex rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            tabIndex={0}
          />
        }
      >
        {group}
      </TooltipTrigger>
      <TooltipContent>
        Nghe cặp A/B/A trước khi chọn Đạt hoặc Chưa.
      </TooltipContent>
    </Tooltip>
  );
}
