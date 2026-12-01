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
 * Đạt/Chưa placeholder. #9 wires it after a take exists; until then the
 * buttons are visibly disabled and a tooltip explains why.
 */
export function Rating({
  value = null,
  disabled = true,
  className,
  onChange,
}: RatingProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label="Đánh giá riff — sẽ mở sau khi có bản ghi"
            className="inline-flex rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            tabIndex={0}
          />
        }
      >
        <ToggleGroup
          aria-label="Đánh giá riff"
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
            className="h-8 border-2 border-foreground px-2 text-[11px] font-black"
            disabled={disabled}
            value="good"
          >
            Đạt
          </ToggleGroupItem>
          <ToggleGroupItem
            className="h-8 border-2 border-foreground px-2 text-[11px] font-black"
            disabled={disabled}
            value="again"
          >
            Chưa
          </ToggleGroupItem>
        </ToggleGroup>
      </TooltipTrigger>
      <TooltipContent>Đạt/Chưa sẽ mở sau khi có bản ghi.</TooltipContent>
    </Tooltip>
  );
}
