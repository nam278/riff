import { useEffect, useState } from 'react';

import { PreferenceToggle } from '@/components/PreferenceToggle';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TranslationBar } from '@/components/TranslationBar';
import { AiSettingsSection } from '@/features/ai/components/AiSettingsSection';
import { BtwPromptField } from '@/features/ai/components/BtwPromptField';
import { PageSubtitleSettings } from '@/features/page-subtitle/components/PageSubtitleSettings';
import type { LookupPreference } from '@/lib/lookup';
import type { PageSubtitleStyle } from '@/lib/page-subtitle-style';
import {
  isThemeMode,
  isThemeStyle,
  themeLabel,
  themeStyleLabel,
  THEME_ORDER,
  THEME_STYLE_ORDER,
} from '@/lib/theme';
import type { ThemeMode, ThemeStyle } from '@/lib/storage';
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
  preferVietnameseCaptions: boolean;
  preferAiOverOnDevice: boolean;
  setEnabled: (enabled: boolean) => void;
  setSource: (source: TranslationSource) => void;
  setPreferVietnameseCaptions: (enabled: boolean) => void;
  setPreferAiOverOnDevice: (enabled: boolean) => void;
  download: () => void;
  retry: () => void;
};

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  onThemeChange: (theme: ThemeMode) => void;
  themeStyle: ThemeStyle;
  onThemeStyleChange: (style: ThemeStyle) => void;
  autoScroll: boolean;
  onAutoScrollChange: (enabled: boolean) => void;
  pageSubtitle: boolean;
  onPageSubtitleChange: (enabled: boolean) => void;
  pageSubtitleInVideo: boolean;
  onPageSubtitleInVideoChange: (inVideo: boolean) => void;
  pageSubtitleStyle: PageSubtitleStyle;
  onPageSubtitleStyleChange: (style: PageSubtitleStyle) => void;
  translation: TranslationSettings;
  lookup: LookupPreference;
  btw: {
    enabled: boolean;
    setEnabled: (enabled: boolean) => void;
    systemPrompt: string;
    setSystemPrompt: (prompt: string) => void;
    resetSystemPrompt: () => void;
  };
  onClearAiCache: () => Promise<void>;
};

/** One settings surface in the side panel (issue #28). Changes persist
 * immediately; there is no Save button and no separate options page. */
export function SettingsDialog({
  open,
  onOpenChange,
  theme,
  resolvedTheme,
  onThemeChange,
  themeStyle,
  onThemeStyleChange,
  autoScroll,
  onAutoScrollChange,
  pageSubtitle,
  onPageSubtitleChange,
  pageSubtitleInVideo,
  onPageSubtitleInVideoChange,
  pageSubtitleStyle,
  onPageSubtitleStyleChange,
  translation,
  lookup,
  btw,
  onClearAiCache,
}: SettingsDialogProps) {
  const [tab, setTab] = useState('appearance');
  // Keep the AI tab mounted after its first visit so an unsaved key or
  // manually typed model ID survives switching tabs while Settings is open.
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<string>>(
    () => new Set(['appearance']),
  );
  const selectTab = (value: string) => {
    setTab(value);
    setVisitedTabs((previous) =>
      previous.has(value) ? previous : new Set(previous).add(value),
    );
  };

  // At the narrowest side-panel width the six-tab strip scrolls sideways.
  // Keep the active tab in view even when the panel is resized while open.
  useEffect(() => {
    if (!open) {
      return;
    }
    document
      .getElementById('settings-tabs')
      ?.querySelector<HTMLElement>('[data-active]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [open, tab]);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="grid max-h-[85dvh] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden">
        <DialogHeader>
          <DialogTitle className="comic-title text-2xl">Cài đặt</DialogTitle>
          <DialogDescription className="text-sm">
            Áp dụng ngay và lưu trên máy. Không có tài khoản, không đồng bộ.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          className="flex min-h-0 min-w-0 flex-col gap-2"
          onValueChange={(value) => {
            if (typeof value === 'string') {
              selectTab(value);
            }
          }}
          value={tab}
        >
          <TabsList
            className="comic-shadow-sm flex h-auto! min-h-8 w-full min-w-0 justify-start overflow-x-auto overscroll-x-contain rounded-lg border-2 border-foreground bg-muted/60 p-0.5 [scrollbar-width:thin]"
            id="settings-tabs"
          >
            <TabsTrigger
              className="h-6 min-w-fit flex-1 rounded-md px-1 text-[11px] font-black"
              value="appearance"
            >
              Giao diện
            </TabsTrigger>
            <TabsTrigger
              className="h-6 min-w-fit flex-1 rounded-md px-1 text-[11px] font-black"
              value="study"
            >
              Học
            </TabsTrigger>
            <TabsTrigger
              className="h-6 min-w-fit flex-1 rounded-md px-1 text-[11px] font-black"
              value="subtitle"
            >
              Phụ đề
            </TabsTrigger>
            <TabsTrigger
              className="h-6 min-w-fit flex-1 rounded-md px-1 text-[11px] font-black"
              value="ai"
            >
              AI
            </TabsTrigger>
            <TabsTrigger
              className="h-6 min-w-fit flex-1 rounded-md px-1 text-[11px] font-black"
              value="translation"
            >
              Dịch
            </TabsTrigger>
            <TabsTrigger
              className="h-6 min-w-fit flex-1 rounded-md px-1 text-[11px] font-black"
              value="lookup"
            >
              Tra từ
            </TabsTrigger>
          </TabsList>

          <TabsContent
            className="min-h-0 overflow-y-auto pr-0.5"
            value="appearance"
          >
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase">
                  Kiểu
                </span>
                <ToggleGroup
                  aria-label="Kiểu giao diện"
                  className="comic-shadow-sm w-full rounded-lg border-2 border-foreground bg-card p-0.5"
                  onValueChange={(values) => {
                    const next = values[0];
                    if (isThemeStyle(next)) {
                      onThemeStyleChange(next);
                    }
                  }}
                  value={[themeStyle]}
                >
                  {THEME_STYLE_ORDER.map((style) => (
                    <ToggleGroupItem
                      className="h-7 flex-1 rounded-md px-1 text-[11px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
                      key={style}
                      value={style}
                    >
                      {themeStyleLabel(style)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase">
                  Chế độ
                </span>
                <ToggleGroup
                  aria-label="Chế độ sáng tối"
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
              </div>
            </div>
          </TabsContent>

          <TabsContent className="min-h-0 overflow-y-auto pr-0.5" value="study">
            <div className="flex flex-col gap-2.5">
              <PreferenceToggle
                checked={autoScroll}
                hint="Ở Xem, danh sách tự cuộn theo câu đang phát."
                label="Tự cuộn transcript"
                onChange={onAutoScrollChange}
              />
            </div>
          </TabsContent>

          <TabsContent
            className="min-h-0 overflow-y-auto pr-0.5"
            value="subtitle"
          >
            <PageSubtitleSettings
              onPageSubtitleChange={onPageSubtitleChange}
              onPageSubtitleInVideoChange={onPageSubtitleInVideoChange}
              onStyleChange={onPageSubtitleStyleChange}
              pageSubtitle={pageSubtitle}
              pageSubtitleInVideo={pageSubtitleInVideo}
              style={pageSubtitleStyle}
              theme={resolvedTheme}
            />
          </TabsContent>

          <TabsContent
            className="min-h-0 overflow-y-auto pr-0.5"
            keepMounted={visitedTabs.has('ai')}
            value="ai"
          >
            <div className="flex flex-col gap-2.5">
              <PreferenceToggle
                checked={btw.enabled}
                hint="Gõ /btw trong ô tra từ để hỏi AI nối tiếp theo video. Chỉ gửi câu hỏi và ngữ cảnh bạn chọn; chat chỉ trong phiên panel, không lưu lịch sử."
                label="Bật /btw hỏi AI"
                onChange={btw.setEnabled}
              />
              <BtwPromptField
                onChange={btw.setSystemPrompt}
                onReset={btw.resetSystemPrompt}
                value={btw.systemPrompt}
              />
              <Separator />
              <AiSettingsSection onClearCache={onClearAiCache} />
            </div>
          </TabsContent>

          <TabsContent
            className="min-h-0 overflow-y-auto pr-0.5"
            value="translation"
          >
            <div className="flex flex-col gap-2.5">
              <PreferenceToggle
                checked={translation.enabled}
                hint="On-device và YouTube không gửi text ra ngoài. Nguồn AI gửi câu đang chọn, câu trước đó làm ngữ cảnh, các câu đang thấy và tối đa 3 câu kế tiếp trong panel hoặc trên thanh phụ đề tới nhà cung cấp AI đã chọn. Tự động chỉ gửi text tới AI khi bật Ưu tiên AI trong Tự động."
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
              {translation.enabled &&
              (translation.source === 'auto' ||
                translation.source === 'youtube') ? (
                <PreferenceToggle
                  checked={translation.preferVietnameseCaptions}
                  hint="Nếu video có track phụ đề tiếng Việt, dùng track đó trước; không có hoặc tải lỗi mới chuyển bước tiếp theo. Với Tự động, đây là bước đầu tiên trước AI."
                  label="Ưu tiên phụ đề VI có sẵn"
                  onChange={translation.setPreferVietnameseCaptions}
                />
              ) : null}
              {translation.enabled && translation.source === 'auto' ? (
                <PreferenceToggle
                  checked={translation.preferAiOverOnDevice}
                  hint="Thứ tự khi bật: phụ đề VI có sẵn → AI → YouTube tự dịch → on-device. AI chỉ chạy khi đã có key và có thể tốn token; lỗi AI sẽ fallback kèm hint, không fallback âm thầm."
                  label="Ưu tiên AI trong Tự động"
                  onChange={translation.setPreferAiOverOnDevice}
                />
              ) : null}
            </div>
          </TabsContent>

          <TabsContent className="min-h-0 overflow-y-auto pr-0.5" value="lookup">
            <div className="flex flex-col gap-2.5">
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
                    Click thường vẫn phát/chọn câu. Bật click đúp sẽ làm click
                    chọn câu trễ khoảng 200ms để không phát câu trước khi card
                    mở.
                  </p>
                  <PreferenceToggle
                    checked={lookup.page}
                    hint="Bôi đen ở bất kỳ trang web nào, không chỉ transcript. Cần quyền đọc trang khi cài."
                    label="Tra từ trên mọi trang"
                    onChange={lookup.setPage}
                  />
                  <PreferenceToggle
                    checked={lookup.autoOpen}
                    hint="Tắt để hiện nút “Tra” nhỏ cạnh vùng chọn thay vì mở card ngay."
                    label="Tự mở kết quả"
                    onChange={lookup.setAutoOpen}
                  />
                  <p className="rounded-md border-2 border-foreground/30 bg-muted/60 px-2 py-1.5 text-[10px] leading-snug font-bold text-muted-foreground">
                    Tra từ gửi chữ đã chọn tới dictionaryapi.dev và MyMemory;
                    bật “mọi trang” thì chữ bôi đen trên bất kỳ trang nào cũng
                    được gửi. Bản dịch transcript và phát âm vẫn chạy trên máy.
                  </p>
                </>
              ) : null}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
