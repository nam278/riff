import { PanelRight, PanelTopOpen } from 'lucide-react';

import { Button } from '@/components/ui/button';

type DormantPanelProps = {
  switching: boolean;
  error: string | null;
  onSwitchToSidePanel: () => void;
};

/**
 * The Chrome side panel while the in-page host is the active surface. It must
 * not mount the drill controller: no video polling, loop, recorder or lookup.
 * Switching back writes `side`, closes the host, and lets `App` mount the
 * normal controller in this same document.
 */
export function DormantPanel({
  switching,
  error,
  onSwitchToSidePanel,
}: DormantPanelProps) {
  return (
    <div
      className="flex h-dvh w-full flex-col overflow-hidden bg-background"
      data-skin-surface=""
    >
      <header className="shrink-0 px-3 pt-2.5">
        <h1 className="comic-title text-3xl leading-none">RIFF!</h1>
      </header>

      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 pb-10 text-center">
        <span className="grid size-14 place-items-center rounded-full border-2 border-foreground bg-secondary shadow-[3px_3px_0_0_var(--foreground)]">
          <PanelTopOpen aria-hidden="true" className="size-6" />
        </span>

        <div>
          <h2 className="text-lg font-black">Đang mở trên trang</h2>
          <p className="mt-1 text-sm leading-snug text-muted-foreground">
            Bạn đang chọn hiển thị panel trong trang YouTube. Chuyển về đây để
            tiếp tục với side panel.
          </p>
        </div>

        {error !== null ? (
          <p
            className="rounded-md border-2 border-foreground/30 bg-destructive/15 px-2 py-1 text-xs leading-snug font-bold text-destructive"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        <Button
          disabled={switching}
          onClick={onSwitchToSidePanel}
          type="button"
        >
          <PanelRight aria-hidden="true" />
          {switching ? 'Đang chuyển…' : 'Chuyển về side panel'}
        </Button>
      </main>
    </div>
  );
}
