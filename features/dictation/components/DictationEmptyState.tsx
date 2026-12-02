import { Headphones, Sparkles } from 'lucide-react';

import { EmptyStateCard } from '@/components/EmptyStateCard';
import { Button } from '@/components/ui/button';

type DictationEmptyStateProps = {
  onSwitchToPractice: () => void;
};

/** A video without captions cannot be dictated; offer the manual A/B drill. */
export function DictationEmptyState({
  onSwitchToPractice,
}: DictationEmptyStateProps) {
  return (
    <EmptyStateCard
      description="Video này không có transcript để nghe chép. Chuyển sang Luyện để luyện bằng A/B thủ công."
      icon={Headphones}
      title="Nghe chép cần phụ đề"
    >
      <Button
        className="mt-3 w-full text-[11px] font-black tracking-[0.12em] uppercase"
        onClick={onSwitchToPractice}
        size="sm"
        variant="outline"
      >
        <Sparkles aria-hidden="true" />
        Chuyển sang Luyện
      </Button>
    </EmptyStateCard>
  );
}
