import { useState } from 'react';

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
import type { LookupPreference } from '@/lib/lookup';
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
  setEnabled: (enabled: boolean) => void;
  setSource: (source: TranslationSource) => void;
  setPreferVietnameseCaptions: (enabled: boolean) => void;
  download: () => void;
  retry: () => void;
};

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  themeStyle: ThemeStyle;
  onThemeStyleChange: (style: ThemeStyle) => void;
  autoScroll: boolean;
  onAutoScrollChange: (enabled: boolean) => void;
  pageSubtitle: boolean;
  onPageSubtitleChange: (enabled: boolean) => void;
  pageSubtitleInVideo: boolean;
  onPageSubtitleInVideoChange: (inVideo: boolean) => void;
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
  themeStyle,
  onThemeStyleChange,
  autoScroll,
  onAutoScrollChange,
  pageSubtitle,
  onPageSubtitleChange,
  pageSubtitleInVideo,
  onPageSubtitleInVideoChange,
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

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden">
        <DialogHeader>
          <DialogTitle className="comic-title text-2xl">Cài đặt</DialogTitle>
          <DialogDescription className="text-sm">
            Áp dụng ngay và lưu trên máy. Không có tài khoản, không đồng bộ.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          className="flex min-h-0 flex-col gap-2"
          onValueChange={(value) => {
            if (typeof value === 'string') {
              selectTab(value);
            }
          }}
          value={tab}
        >
          <TabsList className="comic-shadow-sm h-8 w-full rounded-lg border-2 border-foreground bg-muted/60 p-0.5">
            <TabsTrigger
              className="h-6 flex-1 rounded-md px-1 text-[11px] font-black"
              value="appearance"
            >
              Giao diện
            </TabsTrigger>
            <TabsTrigger
              className="h-6 flex-1 rounded-md px-1 text-[11px] font-black"
              value="study"
            >
              Học
            </TabsTrigger>
            <TabsTrigger
              className="h-6 flex-1 rounded-md px-1 text-[11px] font-black"
              value="ai"
            >
              AI
            </TabsTrigger>
            <TabsTrigger
              className="h-6 flex-1 rounded-md px-1 text-[11px] font-black"
              value="translation"
            >
              Dịch
            </TabsTrigger>
            <TabsTrigger
              className="h-6 flex-1 rounded-md px-1 text-[11px] font-black"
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
              <PreferenceToggle
                checked={pageSubtitle}
                hint="Hiện câu đang phát (EN + VI nếu bật dịch) trên trang YouTube. Chạy cả khi panel đóng; chọn từ để tra như bình thường."
                label="Phụ đề trên trang"
                onChange={onPageSubtitleChange}
              />
              {pageSubtitle ? (
                <div className="border-l-2 border-foreground/20 pl-3">
                  <PreferenceToggle
                    checked={pageSubtitleInVideo}
                    hint="Bật: chữ trắng viền đen trong player như caption YouTube, tự hiện cả khi fullscreen. Tắt: thanh đầy đủ dưới video."
                    label="Phụ đề trong video"
                    onChange={onPageSubtitleInVideoChange}
                  />
                </div>
              ) : null}
            </div>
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
                hint="On-device và YouTube không gửi text ra ngoài. Nguồn AI gửi câu đang chọn và các câu đang thấy tới nhà cung cấp AI đã chọn."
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
                  hint="Nếu video có track phụ đề tiếng Việt, dùng track đó trước; không có hoặc tải lỗi mới lấy bản dịch tự động từ track tiếng Anh. Chỉ áp dụng cho nguồn YouTube."
                  label="Ưu tiên phụ đề VI có sẵn"
                  onChange={translation.setPreferVietnameseCaptions}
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
                    chọn câu trễ khoảng 200ms để không phát riff trước khi card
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
