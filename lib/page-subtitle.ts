/**
 * Page subtitle contract (v1.12).
 *
 * The strip under the YouTube player is standalone: it asks the background for
 * the settings slice it cannot read from storage, then fetches the transcript
 * and translates the current sentence itself, warming the next three for AI.
 * Closing the side panel never removes it. This module stays pure so the payload rules are testable without
 * Chrome or the page DOM.
 */

import type {
  Segment,
  TranscriptFailureReason,
  TranscriptResult,
} from './messages';
import { isPracticeMode, type PracticeMode } from './modes';
import {
  isPageLookupSettings,
  pickPageLookupSettings,
  samePageLookupSettings,
  type PageLookupSettings,
} from './lookup-settings';
import {
  isPageSubtitleStyle,
  samePageSubtitleStyle,
  type PageSubtitleStyle,
} from './page-subtitle-style';
import type { Settings, ThemeMode, ThemeStyle } from './storage';
import { isThemeStyle } from './theme';
import { isTransientTranscriptFailure } from './transcript-retry';
import {
  AI_TRANSLATION_BATCH_MAX,
  isTranslationSource,
  translationForRange,
  type AiTranslationContextTarget,
  type TranslationSource,
} from './translation';
/**
 * v1.16: moving a shadow host closes its showing popover without a `toggle`
 * event. The page-subtitle host dispatches this after a real reparent so the
 * lookup stack can clear a card that is no longer visible.
 */
export const PAGE_SUBTITLE_HOST_MOVED_EVENT =
  'riff:page-subtitle-host-moved';

export type PageSubtitleSettings = {
  /** `Settings.pageSubtitle`; the only on/off switch. */
  enabled: boolean;
  /** v1.16: overlay inside the player instead of the row under it. */
  inVideo: boolean;
  /** Nghe chép hides every sentence, so the strip stays off in that mode. */
  practiceMode: PracticeMode;
  theme: ThemeMode;
  themeStyle: ThemeStyle;
  translationEnabled: boolean;
  translationSource: TranslationSource;
  /** v1.14: use an existing VI track before YouTube auto-translation. */
  preferVietnameseCaptions: boolean;
  /**
   * v1.21: `auto` tries AI after a native VI track and before `tlang=vi`.
   * Optional so a content script can talk to a background from before v1.21.
   */
  preferAiOverOnDevice?: boolean;
  /** v1.17: global EN/VI line styles plus the shared background. */
  style: PageSubtitleStyle;
  /** Same lookup slice the page-wide overlay uses. */
  lookup: PageLookupSettings;
};

export function pickPageSubtitleSettings(
  settings: Settings,
  aiSignature = '',
): PageSubtitleSettings {
  return {
    enabled: settings.pageSubtitle,
    inVideo: settings.pageSubtitleInVideo,
    practiceMode: settings.practiceMode,
    theme: settings.theme,
    themeStyle: settings.themeStyle,
    translationEnabled: settings.translationEnabled,
    translationSource: settings.translationSource,
    preferVietnameseCaptions: settings.preferVietnameseCaptions,
    preferAiOverOnDevice: settings.preferAiOverOnDevice,
    style: {
      en: { ...settings.pageSubtitleStyle.en },
      vi: { ...settings.pageSubtitleStyle.vi },
      background: { ...settings.pageSubtitleStyle.background },
    },
    lookup: pickPageLookupSettings(settings, aiSignature),
  };
}

/**
 * v1.21: whether the strip may warm AI translations for upcoming sentences.
 * Explicit AI always may. `auto` may only when the AI preference is on and the
 * VI track check has settled; a native track's covered sentences are filtered
 * out by `pageSubtitleAiPrefetchTargets` so it never wastes tokens on them.
 */
export function pageSubtitleAiPrefetchEligible(
  settings: Pick<
    PageSubtitleSettings,
    | 'translationEnabled'
    | 'translationSource'
    | 'preferAiOverOnDevice'
    | 'preferVietnameseCaptions'
  >,
  cues: { loaded: boolean },
): boolean {
  if (!settings.translationEnabled) {
    return false;
  }
  if (settings.translationSource === 'ai') {
    return true;
  }
  if (
    settings.translationSource !== 'auto' ||
    !settings.preferAiOverOnDevice
  ) {
    return false;
  }
  if (!settings.preferVietnameseCaptions) {
    return true;
  }
  return cues.loaded;
}

/**
 * v1.21: drop prefetch targets that a native VI track already covers. The
 * panel does the same per row; this keeps the strip from spending AI tokens on
 * sentences whose native translation will win.
 */
export function pageSubtitleAiPrefetchTargets(
  targets: readonly AiTranslationContextTarget[],
  segments: readonly Pick<Segment, 'id' | 'startMs' | 'endMs'>[],
  nativeCues: readonly Pick<Segment, 'startMs' | 'endMs' | 'text'>[] | null,
): AiTranslationContextTarget[] {
  if (nativeCues === null) {
    return [...targets];
  }
  const byId = new Map(segments.map((segment) => [segment.id, segment]));
  return targets.filter((target) => {
    const segment = byId.get(target.id);
    if (segment === undefined) {
      return true;
    }
    return (
      translationForRange(nativeCues, segment.startMs, segment.endMs) === null
    );
  });
}

export function samePageSubtitleSettings(
  left: PageSubtitleSettings,
  right: PageSubtitleSettings,
): boolean {
  return (
    left.enabled === right.enabled &&
    left.inVideo === right.inVideo &&
    left.practiceMode === right.practiceMode &&
    left.theme === right.theme &&
    left.themeStyle === right.themeStyle &&
    left.translationEnabled === right.translationEnabled &&
    left.translationSource === right.translationSource &&
    left.preferVietnameseCaptions === right.preferVietnameseCaptions &&
    left.preferAiOverOnDevice === right.preferAiOverOnDevice &&
    samePageSubtitleStyle(left.style, right.style) &&
    samePageLookupSettings(left.lookup, right.lookup)
  );
}

export function isPageSubtitleSettings(
  value: unknown,
): value is PageSubtitleSettings {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.enabled === 'boolean' &&
    typeof value.inVideo === 'boolean' &&
    isPracticeMode(value.practiceMode) &&
    (value.theme === 'light' ||
      value.theme === 'dark' ||
      value.theme === 'system') &&
    isThemeStyle(value.themeStyle) &&
    typeof value.translationEnabled === 'boolean' &&
    isTranslationSource(value.translationSource) &&
    typeof value.preferVietnameseCaptions === 'boolean' &&
    (value.preferAiOverOnDevice === undefined ||
      typeof value.preferAiOverOnDevice === 'boolean') &&
    isPageSubtitleStyle(value.style) &&
    isPageLookupSettings(value.lookup)
  );
}

/** The page strip asks for this slice on load (content scripts cannot read storage). */
export type PageSubtitleSettingsRequest = {
  type: 'GET_PAGE_SUBTITLE_SETTINGS';
};

export const PAGE_SUBTITLE_SETTINGS_REQUEST: PageSubtitleSettingsRequest = {
  type: 'GET_PAGE_SUBTITLE_SETTINGS',
};

/** Background broadcast after any index change (toggle, mode, theme, translation, lookup). */
export type PageSubtitleSettingsMessage = {
  type: 'PAGE_SUBTITLE_SETTINGS_CHANGED';
  settings: PageSubtitleSettings;
};

export type PageSubtitleSettingsResponse =
  | { ok: true; settings: PageSubtitleSettings }
  | { ok: false; error: 'unavailable' };

export function isPageSubtitleSettingsRequest(
  value: unknown,
): value is PageSubtitleSettingsRequest {
  return isRecord(value) && value.type === 'GET_PAGE_SUBTITLE_SETTINGS';
}

export function isPageSubtitleSettingsMessage(
  value: unknown,
): value is PageSubtitleSettingsMessage {
  return (
    isRecord(value) &&
    value.type === 'PAGE_SUBTITLE_SETTINGS_CHANGED' &&
    isPageSubtitleSettings(value.settings)
  );
}

export function isPageSubtitleSettingsResponse(
  value: unknown,
): value is PageSubtitleSettingsResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return isPageSubtitleSettings(value.settings);
  }
  return value.ok === false && value.error === 'unavailable';
}

/**
 * The strip fetches captions through the background router, which resolves the
 * sender tab and keeps the Android fallback. A translated request reuses the
 * same path with `translateTo: 'vi'`.
 */
export type PageSubtitleTranscriptRequest = {
  type: 'PAGE_SUBTITLE_TRANSCRIPT';
  videoId: string;
  translateTo?: 'vi';
  /** v1.14: prefer an existing VI track over `tlang=vi` auto-translation. */
  preferNativeVi?: boolean;
};

export type PageSubtitleTranscriptResponse =
  | { ok: true; result: TranscriptResult }
  | { ok: false; error: string };

/**
 * A failed English load is either final for this video or worth a retry.
 * `no-captions` is normally final, but an ad can own the player when the
 * request is made; in that case the next tick after the ad must try again.
 */
export function isFinalPageSubtitleTranscriptFailure(
  reason: TranscriptFailureReason,
  options: { adShowing?: boolean } = {},
): boolean {
  if (reason === 'no-captions') {
    return options.adShowing !== true;
  }
  // The player element can still be mounting right after a SPA transition;
  // `no-video` is not definitive for the strip while the watch URL is live.
  if (reason === 'no-video') {
    return false;
  }
  return !isTransientTranscriptFailure(reason);
}

/** First retry delay for a failed strip transcript load. */
export const PAGE_SUBTITLE_RETRY_BASE_MS = 1_000;
/** Ceiling for the strip transcript backoff. */
export const PAGE_SUBTITLE_RETRY_MAX_MS = 30_000;

function backoffDelayMs(attempt: number, baseMs: number, maxMs: number): number {
  const safe = Number.isFinite(attempt) ? Math.floor(attempt) : 1;
  const exponent = Math.min(Math.max(safe, 1), 16) - 1;
  return Math.min(baseMs * 2 ** exponent, maxMs);
}

export function pageSubtitleRetryDelayMs(attempt: number): number {
  return backoffDelayMs(
    attempt,
    PAGE_SUBTITLE_RETRY_BASE_MS,
    PAGE_SUBTITLE_RETRY_MAX_MS,
  );
}

/** First retry delay for a failed VI cue set; cue fetches are less urgent. */
export const PAGE_SUBTITLE_TRANSLATION_RETRY_BASE_MS = 5_000;
/** Ceiling for the strip translation backoff. */
export const PAGE_SUBTITLE_TRANSLATION_RETRY_MAX_MS = 60_000;

export function pageSubtitleTranslationRetryDelayMs(attempt: number): number {
  return backoffDelayMs(
    attempt,
    PAGE_SUBTITLE_TRANSLATION_RETRY_BASE_MS,
    PAGE_SUBTITLE_TRANSLATION_RETRY_MAX_MS,
  );
}

/**
 * A failed VI cue fetch can be retried unless the source itself said it can
 * never translate this video. `no-captions` is transient here: the English
 * transcript already loaded, so a missing track is an ad/player race.
 */
export function isFinalPageSubtitleTranslationFailure(
  reason: TranscriptFailureReason,
): boolean {
  return (
    reason === 'no-video' ||
    reason === 'blocked' ||
    reason === 'login-required' ||
    reason === 'live-unsupported' ||
    reason === 'not-translatable'
  );
}

export function isPageSubtitleTranscriptRequest(
  value: unknown,
): value is PageSubtitleTranscriptRequest {
  return (
    isRecord(value) &&
    value.type === 'PAGE_SUBTITLE_TRANSCRIPT' &&
    typeof value.videoId === 'string' &&
    value.videoId.length > 0 &&
    (value.translateTo === undefined || value.translateTo === 'vi') &&
    (value.preferNativeVi === undefined ||
      typeof value.preferNativeVi === 'boolean')
  );
}

export function isPageSubtitleTranscriptResponse(
  value: unknown,
): value is PageSubtitleTranscriptResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return (
      isRecord(value.result) && typeof value.result.ok === 'boolean'
    );
  }
  return value.ok === false && typeof value.error === 'string';
}

/**
 * AI translation runs in the background because the content script can neither
 * read the key nor reliably reach the provider under YouTube's CSP. The current
 * sentence crosses the single seam; up to three prefetched rows cross the
 * bounded batch seam. The key stays in storage.
 */
export type PageSubtitleAiRequest = {
  type: 'PAGE_SUBTITLE_TRANSLATE_AI';
  videoId: string;
  text: string;
  /** Immediately preceding English sentence; empty at the start. */
  context: string;
};

export type PageSubtitleAiResponse =
  | { ok: true; translation: string | null }
  | { ok: false; error: string };

export function isPageSubtitleAiRequest(
  value: unknown,
): value is PageSubtitleAiRequest {
  return (
    isRecord(value) &&
    value.type === 'PAGE_SUBTITLE_TRANSLATE_AI' &&
    typeof value.videoId === 'string' &&
    value.videoId.length > 0 &&
    typeof value.text === 'string' &&
    value.text.trim().length > 0 &&
    typeof value.context === 'string'
  );
}

export function isPageSubtitleAiResponse(
  value: unknown,
): value is PageSubtitleAiResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return (
      value.translation === null ||
      (typeof value.translation === 'string' &&
        value.translation.trim().length > 0)
    );
  }
  return value.ok === false && typeof value.error === 'string';
}

/**
 * Wire-level alias of the shared planner constant; page-subtitle requests and
 * responses are capped at the same batch size.
 */
export const PAGE_SUBTITLE_AI_BATCH_MAX = AI_TRANSLATION_BATCH_MAX;

export type PageSubtitleAiBatchTarget = {
  text: string;
  context: string;
};

export type PageSubtitleAiBatchRequest = {
  type: 'PAGE_SUBTITLE_TRANSLATE_AI_BATCH';
  videoId: string;
  targets: PageSubtitleAiBatchTarget[];
};

export type PageSubtitleAiBatchResponse =
  | { ok: true; translations: string[] }
  | { ok: false; error: string };

export function isPageSubtitleAiBatchRequest(
  value: unknown,
): value is PageSubtitleAiBatchRequest {
  if (
    !isRecord(value) ||
    value.type !== 'PAGE_SUBTITLE_TRANSLATE_AI_BATCH' ||
    typeof value.videoId !== 'string' ||
    value.videoId.length === 0 ||
    !Array.isArray(value.targets) ||
    value.targets.length === 0 ||
    value.targets.length > PAGE_SUBTITLE_AI_BATCH_MAX
  ) {
    return false;
  }
  return value.targets.every((target) => {
    return (
      isRecord(target) &&
      typeof target.text === 'string' &&
      target.text.trim().length > 0 &&
      typeof target.context === 'string'
    );
  });
}

export function isPageSubtitleAiBatchResponse(
  value: unknown,
): value is PageSubtitleAiBatchResponse {
  if (!isRecord(value)) {
    return false;
  }
  if (value.ok === true) {
    return (
      Array.isArray(value.translations) &&
      value.translations.length > 0 &&
      value.translations.length <= PAGE_SUBTITLE_AI_BATCH_MAX &&
      value.translations.every(
        (translation) =>
          typeof translation === 'string' &&
          translation.trim().length > 0,
      )
    );
  }
  return value.ok === false && typeof value.error === 'string';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
