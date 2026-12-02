import { Skeleton } from '@/components/ui/skeleton';

export function LoadingRiffs() {
  return (
    <div aria-busy="true" aria-label="Đang tải phụ đề" className="flex flex-col gap-2">
      <p className="text-[11px] font-black tracking-[0.14em] text-muted-foreground uppercase">
        Đang tải phụ đề…
      </p>
      {[0, 1, 2, 3].map((row) => (
        <Skeleton
          className="h-[74px] w-full rounded-lg border-2 border-foreground/20"
          key={row}
        />
      ))}
    </div>
  );
}
