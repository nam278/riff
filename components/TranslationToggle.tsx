import { Languages } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

type TranslationToggleProps = {
  enabled: boolean;
  onToggle: () => void;
};

/** Header toggle beside the theme button; off by default (ticket #16). */
export function TranslationToggle({ enabled, onToggle }: TranslationToggleProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={`Bản dịch: ${enabled ? 'bật' : 'tắt'}. Bấm để ${enabled ? 'tắt' : 'bật'}`}
            aria-pressed={enabled}
            className={
              enabled
                ? 'bg-secondary text-foreground hover:bg-secondary/80'
                : 'text-muted-foreground hover:text-foreground'
            }
            onClick={onToggle}
            size="icon-sm"
            type="button"
            variant="ghost"
          />
        }
      >
        <Languages aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>
        Bản dịch: {enabled ? 'bật' : 'tắt'} · bấm để {enabled ? 'tắt' : 'bật'}
      </TooltipContent>
    </Tooltip>
  );
}
