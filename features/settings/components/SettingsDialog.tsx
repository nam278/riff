import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { useSettingsTabs } from '../hooks/useSettingsTabs';
import type { SettingsSectionsProps } from '../settings-types';
import { SettingsContent } from './SettingsContent';

type SettingsDialogProps = SettingsSectionsProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** One settings surface in the side panel (issue #28). Changes persist
 * immediately; there is no Save button and no separate options page. */
export function SettingsDialog({
  open,
  onOpenChange,
  ...sections
}: SettingsDialogProps) {
  const { tab, visitedTabs, selectTab } = useSettingsTabs(open);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="grid h-[85dvh] max-h-[580px] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden">
        <DialogHeader>
          <DialogTitle className="comic-title text-2xl">Cài đặt</DialogTitle>
          <DialogDescription className="text-sm">
            Áp dụng ngay và lưu trên máy. Không có tài khoản, không đồng bộ.
          </DialogDescription>
        </DialogHeader>

        <SettingsContent
          {...sections}
          onSelectTab={selectTab}
          tab={tab}
          visitedTabs={visitedTabs}
        />
      </DialogContent>
    </Dialog>
  );
}
