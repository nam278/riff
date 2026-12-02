import { Headphones } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * Mode shell for Nghe chép (issue #47). The listening queue, playback and
 * answer input replace this card in issues #48–#49.
 */
export function DictationPlaceholderCard() {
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
          Nghe chép
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm leading-snug text-muted-foreground">
          Nghe từng câu rồi gõ lại để kiểm tra chính tả và trật tự từ. Hàng
          đợi nghe và ô chép sẽ có trong bản cập nhật kế tiếp.
        </p>
      </CardContent>
    </Card>
  );
}
