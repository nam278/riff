/**
 * Pure view-model for Settings → Phụ đề (v1.17, issue #60).
 *
 * Keeps the control labels, bounds, preview constants and full-style patches
 * out of the React component so they are testable without the DOM. Persistence
 * still takes a full `PageSubtitleStyle`; every patch here preserves the
 * sibling line and the shared background by reference.
 */

import {
  PAGE_SUBTITLE_AUTO_SHADOW,
  PAGE_SUBTITLE_EDGE_SEED,
  PAGE_SUBTITLE_OPACITY_MAX,
  PAGE_SUBTITLE_OPACITY_MIN,
  PAGE_SUBTITLE_SHADOW_MAX,
  PAGE_SUBTITLE_SHADOW_MIN,
  PAGE_SUBTITLE_SIZE_MAX,
  PAGE_SUBTITLE_SIZE_MIN,
  PAGE_SUBTITLE_WEIGHT_MAX,
  PAGE_SUBTITLE_WEIGHT_MIN,
  createDefaultPageSubtitleStyle,
  isPageSubtitleEdgeStyle,
  isPageSubtitleHexColor,
  resolvePageSubtitleStyle,
  type PageSubtitleBackground,
  type PageSubtitleEdgeStyle,
  type PageSubtitleFontFamily,
  type PageSubtitleLineStyle,
  type PageSubtitleResolvedTheme,
  type PageSubtitleStyle,
  type PageSubtitleSurface,
} from '@/lib/page-subtitle-style';

export type PageSubtitleLineId = 'en' | 'vi';
export type PageSubtitleCustomMode = 'auto' | 'custom';

export const PAGE_SUBTITLE_LINE_LABELS: Record<
  PageSubtitleLineId,
  string
> = {
  en: 'Tiếng Anh',
  vi: 'Tiếng Việt',
};

export const PAGE_SUBTITLE_FONT_OPTIONS: ReadonlyArray<{
  value: PageSubtitleFontFamily;
  label: string;
}> = [
  { value: 'youtube', label: 'YouTube (Roboto)' },
  { value: 'nunito', label: 'Nunito' },
  { value: 'bangers', label: 'Bangers' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Mono' },
];

export const PAGE_SUBTITLE_EDGE_OPTIONS: ReadonlyArray<{
  value: PageSubtitleEdgeStyle;
  label: string;
}> = [
  { value: 'auto', label: 'Tự động' },
  { value: 'none', label: 'Không' },
  { value: 'drop-shadow', label: 'Đổ bóng' },
  { value: 'raised', label: 'Nổi' },
  { value: 'depressed', label: 'Chìm' },
  { value: 'outline', label: 'Viền' },
];

export const PAGE_SUBTITLE_EDGE_HINT =
  'Tự động dùng Đổ bóng trong video và Không ở thanh dưới; chọn một kiểu để áp cho cả overlay lẫn thanh dưới.';

export const PAGE_SUBTITLE_CUSTOM_MODE_OPTIONS: ReadonlyArray<{
  value: PageSubtitleCustomMode;
  label: string;
}> = [
  { value: 'auto', label: 'Tự động' },
  { value: 'custom', label: 'Tuỳ chỉnh' },
];

export const PAGE_SUBTITLE_WEIGHT_STEP = 100;
export const PAGE_SUBTITLE_SIZE_STEP = 5;
export const PAGE_SUBTITLE_SHADOW_STEP = 5;
export const PAGE_SUBTITLE_OPACITY_STEP = 5;

export const PAGE_SUBTITLE_AUTO_BACKGROUND_HINT =
  'Tự động: overlay trong suốt, thanh dưới theo nền YouTube.';

export const PAGE_SUBTITLE_CUSTOM_BACKGROUND_HINT =
  'Nền tuỳ chỉnh áp cho cả overlay và thanh dưới; màu chữ đang tự động chuyển trắng trên cả hai. Màu chữ bạn đã chọn vẫn được giữ.';

export const PAGE_SUBTITLE_BANGERS_HINT =
  'Bangers chỉ có độ đậm 400; các mức đậm khác do trình duyệt tự mô phỏng.';

/**
 * Preview base sizes, in px, before `sizePercent` scaling.
 *
 * Row values mirror the live CSS desktop sizes (18/14; the ≤700px media query
 * uses 16/13). Overlay values are representative rather than exact: the live
 * overlay uses `clamp(18px, 1.65vw, 28px)` / `clamp(14px, 1.2vw, 20px)` and
 * the panel cannot know the player viewport, so the percentage stays
 * meaningful here without mirroring the clamp.
 */
export const PAGE_SUBTITLE_PREVIEW_BASE_PX: Record<
  PageSubtitleSurface,
  Record<PageSubtitleLineId, number>
> = {
  'in-video': { en: 22, vi: 17 },
  below: { en: 18, vi: 14 },
};

/** YouTube's 10%-layer fallback when the row has no custom background. */
export const PAGE_SUBTITLE_ROW_BORDER_FALLBACK: Record<
  PageSubtitleResolvedTheme,
  string
> = {
  light: 'rgba(0, 0, 0, 0.1)',
  dark: 'rgba(255, 255, 255, 0.16)',
};

export function lineColorMode(
  line: PageSubtitleLineStyle,
): PageSubtitleCustomMode {
  return line.color === 'auto' ? 'auto' : 'custom';
}

export function lineShadowMode(
  line: PageSubtitleLineStyle,
): PageSubtitleCustomMode {
  return line.shadow === 'auto' ? 'auto' : 'custom';
}

/**
 * Patch one line and leave the sibling line, the background and every other
 * setting untouched. Numeric controls are clamped to the shared schema bounds
 * and an invalid hex patch is ignored, so storage never receives a value the
 * settings schema would reject.
 */
export function patchLineStyle(
  style: PageSubtitleStyle,
  line: PageSubtitleLineId,
  patch: Partial<PageSubtitleLineStyle>,
): PageSubtitleStyle {
  const current = style[line];
  const next: PageSubtitleLineStyle = { ...current, ...patch };

  if (typeof patch.fontWeight === 'number') {
    next.fontWeight = clampInteger(
      patch.fontWeight,
      PAGE_SUBTITLE_WEIGHT_MIN,
      PAGE_SUBTITLE_WEIGHT_MAX,
      current.fontWeight,
    );
  }
  if (typeof patch.sizePercent === 'number') {
    next.sizePercent = clampInteger(
      patch.sizePercent,
      PAGE_SUBTITLE_SIZE_MIN,
      PAGE_SUBTITLE_SIZE_MAX,
      current.sizePercent,
    );
  }
  if (typeof patch.shadow === 'number') {
    next.shadow = clampInteger(
      patch.shadow,
      PAGE_SUBTITLE_SHADOW_MIN,
      PAGE_SUBTITLE_SHADOW_MAX,
      current.shadow === 'auto' ? PAGE_SUBTITLE_SHADOW_MIN : current.shadow,
    );
  }
  if (patch.color !== undefined) {
    next.color =
      patch.color === 'auto' || isPageSubtitleHexColor(patch.color)
        ? patch.color
        : current.color;
  }
  if (patch.edge !== undefined) {
    next.edge = isPageSubtitleEdgeStyle(patch.edge)
      ? patch.edge
      : current.edge;
  }

  return { ...style, [line]: next };
}

/**
 * Auto → custom seeds the colour currently shown for the previewed surface,
 * so flipping the control does not make the preview jump. Custom → auto
 * stores `auto` and lets the surface theme resolve again.
 */
export function setLineColorMode(
  style: PageSubtitleStyle,
  line: PageSubtitleLineId,
  mode: PageSubtitleCustomMode,
  surface: PageSubtitleSurface,
  theme: PageSubtitleResolvedTheme,
): PageSubtitleStyle {
  const current = style[line];
  if (lineColorMode(current) === mode) {
    return style;
  }
  if (mode === 'auto') {
    return patchLineStyle(style, line, { color: 'auto' });
  }
  const resolved = resolvePageSubtitleStyle(style, surface, theme);
  return patchLineStyle(style, line, { color: resolved[line].color });
}

/**
 * Auto → custom seeds the current auto intensity: the surface default for an
 * auto edge, or 60 for a concrete edge. Custom → auto stores `auto` again.
 */
export function setLineShadowMode(
  style: PageSubtitleStyle,
  line: PageSubtitleLineId,
  mode: PageSubtitleCustomMode,
  surface: PageSubtitleSurface,
): PageSubtitleStyle {
  const current = style[line];
  if (lineShadowMode(current) === mode) {
    return style;
  }
  if (mode === 'auto') {
    return patchLineStyle(style, line, { shadow: 'auto' });
  }
  return patchLineStyle(style, line, {
    shadow:
      current.edge === 'auto'
        ? PAGE_SUBTITLE_AUTO_SHADOW[surface]
        : PAGE_SUBTITLE_EDGE_SEED,
  });
}

/**
 * Pick a character edge. The style is global for both surfaces, and a
 * concrete edge on the under-player row would be invisible at the auto
 * intensity (0), so a concrete edge seeds a visible baseline. Auto/none keep
 * the stored intensity for a later switch.
 */
export function setLineEdge(
  style: PageSubtitleStyle,
  line: PageSubtitleLineId,
  edge: PageSubtitleEdgeStyle,
): PageSubtitleStyle {
  const current = style[line];
  if (current.edge === edge) {
    return style;
  }

  const next = patchLineStyle(style, line, { edge });
  if (edge !== 'auto' && edge !== 'none' && current.shadow === 'auto') {
    return patchLineStyle(next, line, { shadow: PAGE_SUBTITLE_EDGE_SEED });
  }
  return next;
}

/** The concrete edge `auto` resolves to on the previewed surface. */
export function resolveLineEdge(
  style: PageSubtitleStyle,
  line: PageSubtitleLineId,
  surface: PageSubtitleSurface,
  theme: PageSubtitleResolvedTheme,
): Exclude<PageSubtitleEdgeStyle, 'auto'> {
  return resolvePageSubtitleStyle(style, surface, theme)[line].edge;
}

/**
 * Patch the shared background. Colour and opacity stay persisted while the
 * mode is auto, so switching to custom later restores the last values. The
 * opacity is clamped to the schema bounds and an invalid hex is ignored, so
 * every write stays storage-safe.
 */
export function patchBackground(
  style: PageSubtitleStyle,
  patch: Partial<PageSubtitleBackground>,
): PageSubtitleStyle {
  const current = style.background;
  const next: PageSubtitleBackground = { ...current, ...patch };

  if (patch.mode !== undefined) {
    next.mode = patch.mode === 'custom' ? 'custom' : 'auto';
  }
  if (patch.opacity !== undefined) {
    next.opacity = clampInteger(
      patch.opacity,
      PAGE_SUBTITLE_OPACITY_MIN,
      PAGE_SUBTITLE_OPACITY_MAX,
      current.opacity,
    );
  }
  if (patch.color !== undefined) {
    next.color = isPageSubtitleHexColor(patch.color)
      ? patch.color
      : current.color;
  }

  return { ...style, background: next };
}

/** Switching modes only flips the flag; stored colour/opacity are preserved. */
export function setBackgroundMode(
  style: PageSubtitleStyle,
  mode: PageSubtitleBackground['mode'],
): PageSubtitleStyle {
  if (style.background.mode === mode) {
    return style;
  }
  return patchBackground(style, { mode });
}

/**
 * Reset one line to a fresh copy of the defaults while the sibling line and
 * the shared background keep their current values (and references).
 */
export function resetLineStyle(
  style: PageSubtitleStyle,
  line: PageSubtitleLineId,
): PageSubtitleStyle {
  const defaults = createDefaultPageSubtitleStyle();
  return { ...style, [line]: defaults[line] };
}

/** Reset both lines and the background. Master/placement live outside this type. */
export function resetPageSubtitleStyle(): PageSubtitleStyle {
  return createDefaultPageSubtitleStyle();
}

/** Bangers ships only a 400 face; other weights are synthesised by the browser. */
export function pageSubtitleFontHint(
  fontFamily: PageSubtitleFontFamily,
): string | null {
  return fontFamily === 'bangers' ? PAGE_SUBTITLE_BANGERS_HINT : null;
}

/**
 * Accept `#rrggbb` and a bare `rrggbb`, trim and lowercase it. Anything else
 * returns null so the colour input can keep its draft and not commit.
 */
export function normalizePageSubtitleHexDraft(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const candidate = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  return isPageSubtitleHexColor(candidate) ? candidate.toLowerCase() : null;
}

export function pageSubtitlePreviewFontSize(
  surface: PageSubtitleSurface,
  line: PageSubtitleLineId,
  sizeScale: number,
): number {
  return PAGE_SUBTITLE_PREVIEW_BASE_PX[surface][line] * sizeScale;
}

export function pageSubtitlePreviewBorderColor(
  borderColor: string | null,
  theme: PageSubtitleResolvedTheme,
): string {
  return borderColor ?? PAGE_SUBTITLE_ROW_BORDER_FALLBACK[theme];
}

function clampInteger(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}
