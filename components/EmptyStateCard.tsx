import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type EmptyStateCardProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  detail?: string | null;
  children?: ReactNode;
};

/** Shared comic-panel skeleton behind the panel's empty states. */
export function EmptyStateCard({
  children,
  description,
  detail,
  icon: Icon,
  title,
}: EmptyStateCardProps) {
  return (
    <Card
      aria-live="polite"
      className="comic-panel gap-2 border-2 border-foreground bg-card ring-0"
      size="sm"
    >
      <CardHeader className="gap-1">
        <span className="grid size-11 place-items-center rounded-full border-2 border-foreground bg-secondary shadow-[3px_3px_0_0_var(--foreground)]">
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <CardTitle className="comic-title mt-1 text-2xl leading-none">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm leading-snug text-muted-foreground">{description}</p>
        {detail ? (
          <p className="mt-2 rounded-md border-2 border-dashed border-foreground/30 bg-muted/50 px-2 py-1.5 text-[11px] font-bold text-muted-foreground">
            {detail}
          </p>
        ) : null}
        {children}
      </CardContent>
    </Card>
  );
}
