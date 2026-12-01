import { Headphones, LockKeyhole } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/**
 * Take/A-B-A placeholder. Kept as a real component so #9 can fill the two
 * take slots and enable "Nghe cặp" without changing the shell layout.
 */
export function TakeReview() {
  return (
    <Card
      className="comic-panel gap-2 border-2 border-foreground bg-card ring-0"
      size="sm"
    >
      <CardHeader className="gap-1">
        <div className="flex items-center gap-2">
          <CardTitle className="comic-title text-xl leading-none">Bản ghi &amp; so sánh</CardTitle>
          <Badge
            className="border-2 border-foreground bg-secondary text-[11px] font-black"
            variant="secondary"
          >
            Sắp có
          </Badge>
        </div>
        <p className="text-sm leading-snug text-muted-foreground">
          Ghi âm sẽ dừng video, thu tối đa 15 giây và giữ 2 bản ghi trong phiên. Sẽ có ở
          bản sau.
        </p>
      </CardHeader>

      <CardContent className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          {[1, 2].map((take) => (
            <div
              className="rounded-lg border-2 border-dashed border-foreground/30 bg-muted/40 px-2 py-1.5"
              key={take}
            >
              <p className="text-[11px] font-black tracking-[0.12em] uppercase">Bản ghi {take}</p>
              <p className="text-sm font-bold text-muted-foreground">Chưa ghi âm</p>
            </div>
          ))}
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <span
                aria-label="Nghe cặp A/B/A — sẽ mở ở bản sau"
                className="inline-flex w-full rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                tabIndex={0}
              />
            }
          >
            <Button className="w-full text-[11px] font-black tracking-[0.1em] uppercase" disabled variant="outline">
              <LockKeyhole aria-hidden="true" />
              <Headphones aria-hidden="true" />
              Nghe cặp A/B/A
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Cần bản ghi trước. Ghi âm sẽ có ở bản sau.
          </TooltipContent>
        </Tooltip>
      </CardContent>
    </Card>
  );
}
