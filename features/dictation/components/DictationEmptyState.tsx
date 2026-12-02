import { Headphones, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type DictationEmptyStateProps = {
  onSwitchToPractice: () => void;
};

/** A video without captions cannot be dictated; offer the manual A/B drill. */
export function DictationEmptyState({
  onSwitchToPractice,
}: DictationEmptyStateProps) {
  return (
    <Card
      aria-live="polite"
      className="comic-panel gap-2 border-2 border-foreground bg-card ring-0"
      size="sm"
    >
      <CardHeader className="gap-1">
        <span className="grid size-11 place-items-center rounded-full border-2 border-foreground bg-secondary shadow-[3px_3px_0_0_var(--foreground)]">
          <Headphones aria-hidden="true" className="size-5" />
        </span>
        <CardTitle className="comic-title mt-1 text-2xl leading-none">
          Nghe chép cần phụ đề
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm leading-snug text-muted-foreground">
          Video này không có transcript để nghe chép. Chuyển sang Luyện để luyện
          bằng A/B thủ công.
        </p>
        <Button
          className="mt-3 w-full text-[11px] font-black tracking-[0.12em] uppercase"
          onClick={onSwitchToPractice}
          size="sm"
          variant="outline"
        >
          <Sparkles aria-hidden="true" />
          Chuyển sang Luyện
        </Button>
      </CardContent>
    </Card>
  );
}
