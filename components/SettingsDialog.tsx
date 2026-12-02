import type { ReactNode } from 'react';

import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { TranslationBar } from '@/components/TranslationBar';
import { isThemeMode, themeLabel, THEME_ORDER } from '@/lib/theme';
import type { ThemeMode } from '@/lib/storage';
import type {
  RiffTranslationStatus,
  TranslationSource,
} from '@/lib/translation';

type TranslationSettings = {
  enabled: boolean;
  source: TranslationSource;
  status: RiffTranslationStatus;
  label: string;
  hint: string | null;
  action: 'download' | 'retry' | null;
  progress: number | null;
  setEnabled: (enabled: boolean) => void;
  setSource: (source: TranslationSource) => void;
  download: () => void;
  retry: () => void;
};

type LookupSettings = {
  enabled: boolean;
  selection: boolean;
  doubleClick: boolean;
  autoOpen: boolean;
  setEnabled: (enabled: boolean) => void;
  setSelection: (enabled: boolean) => void;
  setDoubleClick: (enabled: boolean) => void;
  setAutoOpen: (enabled: boolean) => void;
};

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  autoScroll: boolean;
  onAutoScrollChange: (enabled: boolean) => void;
  translation: TranslationSettings;
  lookup: LookupSettings;
};

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 className="text-[11px] font-black tracking-[0.14em] uppercase">
          {title}
        </h3>
        <Separator className="flex-1" />
      </div>
      {children}
    </section>
  );
}

function PreferenceToggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-black">{label}</p>
        {hint ? (
          <p className="text-[11px] leading-snug font-bold text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
      <Toggle
        aria-label={`${label}: ${checked ? 'bật' : 'tắt'}. Bấm để ${
          checked ? 'tắt' : 'bật'
        }`}
        className="h-6 shrink-0 rounded-md border-2 border-foreground px-2 text-[10px] font-black tracking-[0.08em] uppercase data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
        onPressedChange={onChange}
        pressed={checked}
        size="sm"
        type="button"
      >
        {checked ? 'Bật' : 'Tắt'}
      </Toggle>
    </div>
  );
}

/** One settings surface in the side panel (issue #28). Changes persist
 * immediately; there is no Save button and no separate options page. */
export function SettingsDialog({
  open,
  onOpenChange,
  theme,
  onThemeChange,
  autoScroll,
  onAutoScrollChange,
  translation,
  lookup,
}: SettingsDialogProps) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[85dvh] gap-3 overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="comic-title text-2xl">Cài đặt</DialogTitle>
          <DialogDescription className="text-sm">
            Áp dụng ngay và lưu trên máy. Không có tài khoản, không đồng bộ.
          </DialogDescription>
        </DialogHeader>

        <Section title="Giao diện">
          <ToggleGroup
            aria-label="Giao diện"
            className="comic-shadow-sm w-full rounded-lg border-2 border-foreground bg-card p-0.5"
            onValueChange={(values) => {
              const next = values[0];
              if (isThemeMode(next)) {
                onThemeChange(next);
              }
            }}
            value={[theme]}
          >
            {THEME_ORDER.map((mode) => (
              <ToggleGroupItem
                className="h-7 flex-1 rounded-md px-1 text-[11px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
                key={mode}
                value={mode}
              >
                {themeLabel(mode)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Section>

        <Section title="Học">
          <PreferenceToggle
            checked={autoScroll}
            hint="Ở Xem, danh sách tự cuộn theo câu đang phát."
            label="Tự cuộn transcript"
            onChange={onAutoScrollChange}
          />
        </Section>

        <Section title="Bản dịch">
          <PreferenceToggle
            checked={translation.enabled}
            hint="Bản dịch transcript chạy local hoặc qua YouTube, không gửi text ra ngoài."
            label="Bật bản dịch EN–VI"
            onChange={translation.setEnabled}
          />
          {translation.enabled ? (
            <TranslationBar
              action={translation.action}
              hint={translation.hint}
              label={translation.label}
              onDownload={translation.download}
              onRetry={translation.retry}
              onSourceChange={translation.setSource}
              progress={translation.progress}
              source={translation.source}
              status={translation.status}
            />
          ) : null}
        </Section>

        <Section title="Tra từ & cụm từ">
          <PreferenceToggle
            checked={lookup.enabled}
            hint="Bôi đen hoặc click đúp một từ trong transcript để tra nghĩa."
            label="Bật tra từ"
            onChange={lookup.setEnabled}
          />
          {lookup.enabled ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-black">Kích hoạt</p>
                <div className="flex flex-wrap justify-end gap-1">
                  <Toggle
                    aria-label="Tra khi bôi đen"
                    className="h-6 rounded-md border-2 border-foreground px-2 text-[10px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
                    onPressedChange={lookup.setSelection}
                    pressed={lookup.selection}
                    size="sm"
                    type="button"
                  >
                    Bôi đen
                  </Toggle>
                  <Toggle
                    aria-label="Tra khi click đúp một từ"
                    className="h-6 rounded-md border-2 border-foreground px-2 text-[10px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
                    onPressedChange={lookup.setDoubleClick}
                    pressed={lookup.doubleClick}
                    size="sm"
                    type="button"
                  >
                    Click đúp
                  </Toggle>
                </div>
              </div>
              <p className="text-[11px] leading-snug font-bold text-muted-foreground">
                Click thường vẫn phát/chọn câu. Bật click đúp sẽ làm click chọn
                câu trễ khoảng 200ms để không phát riff trước khi card mở.
              </p>
              <PreferenceToggle
                checked={lookup.autoOpen}
                hint="Tắt để hiện nút “Tra” nhỏ cạnh vùng chọn thay vì mở card ngay."
                label="Tự mở kết quả"
                onChange={lookup.setAutoOpen}
              />
              <p className="rounded-md border-2 border-foreground/30 bg-muted/60 px-2 py-1.5 text-[10px] leading-snug font-bold text-muted-foreground">
                Tra từ gửi chữ đã chọn tới dictionaryapi.dev và MyMemory. Bản
                dịch transcript vẫn chạy local.
              </p>
            </>
          ) : null}
        </Section>
      </DialogContent>
    </Dialog>
  );
}
