import type { LookupPreference } from '@/lib/lookup';
import type { PageSubtitleStyle } from '@/lib/page-subtitle-style';
import type { ThemeMode, ThemeStyle } from '@/lib/storage';
import type {
  RiffTranslationStatus,
  TranslationSource,
} from '@/lib/translation';

/** Translation controls shared by the sidebar dialog and the popup. */
export type TranslationSettings = {
  enabled: boolean;
  source: TranslationSource;
  /** Live riff status in the panel; readiness probe in the popup. */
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

export type BtwSettings = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  systemPrompt: string;
  setSystemPrompt: (prompt: string) => void;
  resetSystemPrompt: () => void;
};

/** Everything inside Settings, without the dialog shell. */
export type SettingsSectionsProps = {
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
  btw: BtwSettings;
  onClearAiCache: () => Promise<void>;
};
