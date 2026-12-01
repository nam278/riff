import { Monitor, Moon, Sun } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  nextTheme,
  themeLabel,
  type ResolvedTheme,
} from '@/entrypoints/sidepanel/theme';
import type { ThemeMode } from '@/lib/storage';

const ICONS: Record<ThemeMode, typeof Sun> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

type ThemeToggleProps = {
  theme: ThemeMode;
  resolved: ResolvedTheme;
  onChange: (mode: ThemeMode) => void;
};

/**
 * Cycles system → light → dark. The icon shows the chosen mode; the tooltip
 * names it and the next one so the cycle is discoverable without a menu.
 */
export function ThemeToggle({ theme, resolved, onChange }: ThemeToggleProps) {
  const Icon = ICONS[theme];
  const next = nextTheme(theme);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={`Giao diện: ${themeLabel(theme)}. Đổi sang ${themeLabel(next)}`}
            className="text-muted-foreground hover:text-foreground"
            onClick={() => onChange(next)}
            size="icon-sm"
            type="button"
            variant="ghost"
          />
        }
      >
        <Icon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>
        Giao diện: {themeLabel(theme)}
        {theme === 'system' ? ` (${resolved === 'dark' ? 'tối' : 'sáng'})` : ''}
        {' · '}
        bấm để đổi
      </TooltipContent>
    </Tooltip>
  );
}
