/**
 * Page subtitle appearance (v1.17).
 *
 * The persisted style is global and covers both surfaces: the in-player
 * overlay and the row under the player. This module is pure so the content
 * script and the Settings preview resolve the same CSS values without Chrome
 * or the DOM. Defaults keep white overlay text with YouTube's Drop Shadow
 * character edge, and a YouTube-themed flat row.
 *
 * The resolver takes the resolved YouTube theme instead of reading
 * `--yt-spec-*` so auto colours are concrete and testable; the content script
 * still observes the `dark` attribute and feeds the result here.
 */

export const PAGE_SUBTITLE_FONT_FAMILIES = [
  'youtube',
  'nunito',
  'bangers',
  'serif',
  'mono',
] as const;

export type PageSubtitleFontFamily =
  (typeof PAGE_SUBTITLE_FONT_FAMILIES)[number];

/** YouTube-style character edge presets. `auto` resolves per surface. */
export const PAGE_SUBTITLE_EDGE_STYLES = [
  'auto',
  'none',
  'drop-shadow',
  'raised',
  'depressed',
  'outline',
] as const;

export type PageSubtitleEdgeStyle =
  (typeof PAGE_SUBTITLE_EDGE_STYLES)[number];

export type PageSubtitleLineStyle = {
  fontFamily: PageSubtitleFontFamily;
  /** 300–900; Bangers only has a real 400 face. */
  fontWeight: number;
  italic: boolean;
  /** `auto` or a `#rrggbb` colour. */
  color: 'auto' | string;
  /** 75–160; multiplies the surface's responsive base size. */
  sizePercent: number;
  /** `auto` or 0–100 edge intensity; the edge is always black. */
  shadow: 'auto' | number;
  /** YouTube-style character edge; `auto` is Drop Shadow in-video, None on the row. */
  edge: PageSubtitleEdgeStyle;
};

export type PageSubtitleBackground = {
  mode: 'auto' | 'custom';
  /** `#rrggbb`; used when `mode` is `custom`. */
  color: string;
  /** 0–100; used when `mode` is `custom`. */
  opacity: number;
};

export type PageSubtitleStyle = {
  en: PageSubtitleLineStyle;
  vi: PageSubtitleLineStyle;
  background: PageSubtitleBackground;
};

/**
 * Shared with the persisted-settings zod schema so storage and the content
 * guard cannot accept different styles.
 */
export const PAGE_SUBTITLE_HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const PAGE_SUBTITLE_WEIGHT_MIN = 300;
export const PAGE_SUBTITLE_WEIGHT_MAX = 900;
export const PAGE_SUBTITLE_SIZE_MIN = 75;
export const PAGE_SUBTITLE_SIZE_MAX = 160;
export const PAGE_SUBTITLE_SHADOW_MIN = 0;
export const PAGE_SUBTITLE_SHADOW_MAX = 100;
export const PAGE_SUBTITLE_OPACITY_MIN = 0;
export const PAGE_SUBTITLE_OPACITY_MAX = 100;

/** v1.16 keeps the translation line slightly dimmer inside the player. */
export const PAGE_SUBTITLE_OVERLAY_VI_OPACITY = 0.92;

export const PAGE_SUBTITLE_FONT_STACKS: Record<
  PageSubtitleFontFamily,
  string
> = {
  youtube:
    '"Roboto", "YouTube Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
  nunito:
    '"Nunito Variable", "Nunito", ui-rounded, system-ui, sans-serif',
  bangers: '"Bangers", "YouTube Sans", system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, "SFMono-Regular", "Roboto Mono", monospace',
};

/**
 * Canonical defaults. Frozen so the constant can be read anywhere (storage,
 * resolver, tests) while `createDefaultPageSubtitleStyle` stays the only way
 * to get a mutable copy.
 */
export const DEFAULT_PAGE_SUBTITLE_STYLE: PageSubtitleStyle = {
  en: {
    fontFamily: 'youtube',
    fontWeight: 500,
    italic: false,
    color: 'auto',
    sizePercent: 100,
    shadow: 'auto',
    edge: 'auto',
  },
  vi: {
    fontFamily: 'youtube',
    fontWeight: 400,
    italic: false,
    color: 'auto',
    sizePercent: 100,
    shadow: 'auto',
    edge: 'auto',
  },
  background: {
    mode: 'auto',
    color: '#000000',
    opacity: 60,
  },
};
Object.freeze(DEFAULT_PAGE_SUBTITLE_STYLE.en);
Object.freeze(DEFAULT_PAGE_SUBTITLE_STYLE.vi);
Object.freeze(DEFAULT_PAGE_SUBTITLE_STYLE.background);
Object.freeze(DEFAULT_PAGE_SUBTITLE_STYLE);

/** A fresh object so settings copies never share the nested style. */
export function createDefaultPageSubtitleStyle(): PageSubtitleStyle {
  return {
    en: { ...DEFAULT_PAGE_SUBTITLE_STYLE.en },
    vi: { ...DEFAULT_PAGE_SUBTITLE_STYLE.vi },
    background: { ...DEFAULT_PAGE_SUBTITLE_STYLE.background },
  };
}

export function isPageSubtitleHexColor(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    PAGE_SUBTITLE_HEX_COLOR_PATTERN.test(value)
  );
}

function isPageSubtitleLineStyle(
  value: unknown,
): value is PageSubtitleLineStyle {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isPageSubtitleFontFamily(value.fontFamily) &&
    isIntegerBetween(
      value.fontWeight,
      PAGE_SUBTITLE_WEIGHT_MIN,
      PAGE_SUBTITLE_WEIGHT_MAX,
    ) &&
    typeof value.italic === 'boolean' &&
    (value.color === 'auto' || isPageSubtitleHexColor(value.color)) &&
    isNumberBetween(
      value.sizePercent,
      PAGE_SUBTITLE_SIZE_MIN,
      PAGE_SUBTITLE_SIZE_MAX,
    ) &&
    (value.shadow === 'auto' ||
      isNumberBetween(
        value.shadow,
        PAGE_SUBTITLE_SHADOW_MIN,
        PAGE_SUBTITLE_SHADOW_MAX,
      )) &&
    isPageSubtitleEdgeStyle(value.edge)
  );
}

function isPageSubtitleBackground(
  value: unknown,
): value is PageSubtitleBackground {
  if (!isRecord(value)) {
    return false;
  }
  return (
    (value.mode === 'auto' || value.mode === 'custom') &&
    isPageSubtitleHexColor(value.color) &&
    isNumberBetween(
      value.opacity,
      PAGE_SUBTITLE_OPACITY_MIN,
      PAGE_SUBTITLE_OPACITY_MAX,
    )
  );
}

export function isPageSubtitleFontFamily(
  value: unknown,
): value is PageSubtitleFontFamily {
  return PAGE_SUBTITLE_FONT_FAMILIES.includes(
    value as PageSubtitleFontFamily,
  );
}

export function isPageSubtitleEdgeStyle(
  value: unknown,
): value is PageSubtitleEdgeStyle {
  return PAGE_SUBTITLE_EDGE_STYLES.includes(value as PageSubtitleEdgeStyle);
}

export function isPageSubtitleStyle(
  value: unknown,
): value is PageSubtitleStyle {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isPageSubtitleLineStyle(value.en) &&
    isPageSubtitleLineStyle(value.vi) &&
    isPageSubtitleBackground(value.background)
  );
}

export function samePageSubtitleStyle(
  left: PageSubtitleStyle,
  right: PageSubtitleStyle,
): boolean {
  return (
    sameLineStyle(left.en, right.en) &&
    sameLineStyle(left.vi, right.vi) &&
    left.background.mode === right.background.mode &&
    left.background.color === right.background.color &&
    left.background.opacity === right.background.opacity
  );
}

function sameLineStyle(
  left: PageSubtitleLineStyle,
  right: PageSubtitleLineStyle,
): boolean {
  return (
    left.fontFamily === right.fontFamily &&
    left.fontWeight === right.fontWeight &&
    left.italic === right.italic &&
    left.color === right.color &&
    left.sizePercent === right.sizePercent &&
    left.shadow === right.shadow &&
    left.edge === right.edge
  );
}

export type PageSubtitleSurface = 'in-video' | 'below';
export type PageSubtitleResolvedTheme = 'light' | 'dark';

/**
 * Edge intensity levels used by `auto`; the settings intensity slider seeds
 * these when a line switches from auto to custom.
 */
export const PAGE_SUBTITLE_AUTO_SHADOW: Record<PageSubtitleSurface, number> = {
  'in-video': 60,
  below: 0,
};

/**
 * Auto edge reproduces YouTube's caption Drop Shadow in the player and keeps
 * the under-player row flat. Choosing a custom edge overrides this.
 */
export const PAGE_SUBTITLE_AUTO_EDGE: Record<
  PageSubtitleSurface,
  Exclude<PageSubtitleEdgeStyle, 'auto'>
> = {
  'in-video': 'drop-shadow',
  below: 'none',
};

/**
 * Auto intensity for a concrete edge. Unlike the surface-based `auto` edge,
 * a chosen edge should be visible on the under-player row too, where the
 * surface default would be 0.
 */
export const PAGE_SUBTITLE_EDGE_SEED = PAGE_SUBTITLE_AUTO_SHADOW['in-video'];

export type ResolvedPageSubtitleLine = {
  color: string;
  fontFamily: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  /** Multiplier applied to the surface's responsive base size. */
  sizeScale: number;
  /** The concrete edge after resolving `auto`. */
  edge: Exclude<PageSubtitleEdgeStyle, 'auto'>;
  textShadow: string;
};

export type ResolvedPageSubtitleBackground = {
  /** CSS `background` for the bar. */
  background: string;
  /** `transparent` when a custom background hides the row border; null keeps it. */
  borderColor: string | null;
};

export type ResolvedPageSubtitleStyle = {
  en: ResolvedPageSubtitleLine;
  vi: ResolvedPageSubtitleLine;
  background: ResolvedPageSubtitleBackground;
};

/** v1.16 row colours: EN is text-primary, VI is text-secondary. */
const ROW_PRIMARY_TEXT_COLOR: Record<PageSubtitleResolvedTheme, string> = {
  light: '#0f0f0f',
  dark: '#f1f1f1',
};

const ROW_SECONDARY_TEXT_COLOR: Record<PageSubtitleResolvedTheme, string> = {
  light: '#606060',
  dark: '#aaaaaa',
};

type LineRole = 'primary' | 'secondary';

const ROW_BASE_BACKGROUND: Record<PageSubtitleResolvedTheme, string> = {
  light: '#ffffff',
  dark: '#0f0f0f',
};

/**
 * Resolve the persisted style for one surface and YouTube theme. A custom
 * background forces auto text to white on both surfaces; explicit colours win.
 */
export function resolvePageSubtitleStyle(
  style: PageSubtitleStyle,
  surface: PageSubtitleSurface,
  theme: PageSubtitleResolvedTheme,
): ResolvedPageSubtitleStyle {
  const customBackground = style.background.mode === 'custom';

  return {
    en: resolveLine(style.en, surface, theme, customBackground, 'primary'),
    vi: resolveLine(style.vi, surface, theme, customBackground, 'secondary'),
    background: customBackground
      ? {
          background: hexToRgba(
            style.background.color,
            style.background.opacity,
          ),
          borderColor: 'transparent',
        }
      : {
          background:
            surface === 'in-video'
              ? 'transparent'
              : ROW_BASE_BACKGROUND[theme],
          borderColor: null,
        },
  };
}

function resolveLine(
  line: PageSubtitleLineStyle,
  surface: PageSubtitleSurface,
  theme: PageSubtitleResolvedTheme,
  customBackground: boolean,
  role: LineRole,
): ResolvedPageSubtitleLine {
  const autoColor =
    surface === 'in-video' || customBackground
      ? '#ffffff'
      : role === 'primary'
        ? ROW_PRIMARY_TEXT_COLOR[theme]
        : ROW_SECONDARY_TEXT_COLOR[theme];
  const edge =
    line.edge === 'auto' ? PAGE_SUBTITLE_AUTO_EDGE[surface] : line.edge;
  const shadow =
    line.shadow === 'auto'
      ? line.edge === 'auto'
        ? PAGE_SUBTITLE_AUTO_SHADOW[surface]
        : PAGE_SUBTITLE_EDGE_SEED
      : line.shadow;

  return {
    color: line.color === 'auto' ? autoColor : line.color,
    fontFamily: PAGE_SUBTITLE_FONT_STACKS[line.fontFamily],
    fontWeight: line.fontWeight,
    fontStyle: line.italic ? 'italic' : 'normal',
    sizeScale: line.sizePercent / 100,
    edge,
    textShadow: pageSubtitleEdgeShadow(edge, shadow),
  };
}

type EdgeLayer = { geometry: string; alpha: number };

/** YouTube-style character edges. Geometry is em-based so it scales with text. */
const EDGE_LAYERS: Record<
  Exclude<PageSubtitleEdgeStyle, 'auto' | 'none'>,
  readonly EdgeLayer[]
> = {
  'drop-shadow': [
    { geometry: '0 0.08em 0.12em', alpha: 0.9 },
    { geometry: '0 0.14em 0.35em', alpha: 0.7 },
    { geometry: '0 0.3em 0.7em', alpha: 0.45 },
  ],
  raised: [
    { geometry: '0 0.05em 0', alpha: 0.95 },
    { geometry: '0 0.1em 0', alpha: 0.8 },
    { geometry: '0 0.16em 0.12em', alpha: 0.6 },
    { geometry: '0 0.28em 0.5em', alpha: 0.35 },
  ],
  depressed: [
    { geometry: '0 -0.05em 0', alpha: 0.95 },
    { geometry: '0 -0.1em 0', alpha: 0.8 },
    { geometry: '0 -0.16em 0.12em', alpha: 0.6 },
    { geometry: '0 -0.28em 0.5em', alpha: 0.35 },
  ],
  outline: [
    { geometry: '-0.06em -0.06em 0', alpha: 0.95 },
    { geometry: '0.06em -0.06em 0', alpha: 0.95 },
    { geometry: '-0.06em 0.06em 0', alpha: 0.95 },
    { geometry: '0.06em 0.06em 0', alpha: 0.95 },
    { geometry: '0 0.2em 0.3em', alpha: 0.45 },
  ],
};

/**
 * Resolve one edge style at a 0–100 intensity. 0 or `none` turns it off; 60
 * is the baseline (the auto overlay level), and higher values scale the black
 * alpha up to 1 without changing the geometry.
 */
export function pageSubtitleEdgeShadow(
  edge: Exclude<PageSubtitleEdgeStyle, 'auto'>,
  level: number,
): string {
  if (
    edge === 'none' ||
    !Number.isFinite(level) ||
    level <= 0
  ) {
    return 'none';
  }
  const layers = EDGE_LAYERS[edge];
  const scale =
    Math.min(level, PAGE_SUBTITLE_SHADOW_MAX) /
    PAGE_SUBTITLE_AUTO_SHADOW['in-video'];
  return layers
    .map(({ geometry, alpha }) => {
      const value = Math.min(1, alpha * scale);
      return `${geometry} rgba(0, 0, 0, ${formatAlpha(value)})`;
    })
    .join(', ');
}

export function hexToRgba(hex: string, opacityPercent: number): string {
  const red = parseHexPair(hex, 1);
  const green = parseHexPair(hex, 3);
  const blue = parseHexPair(hex, 5);
  const opacity =
    Math.min(
      PAGE_SUBTITLE_OPACITY_MAX,
      Math.max(
        PAGE_SUBTITLE_OPACITY_MIN,
        Number.isFinite(opacityPercent) ? opacityPercent : 0,
      ),
    ) / 100;
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
}

function parseHexPair(hex: string, offset: number): number {
  const parsed = Number.parseInt(hex.slice(offset, offset + 2), 16);
  return Number.isNaN(parsed) ? 0 : Math.min(255, Math.max(0, parsed));
}

function formatAlpha(value: number): string {
  return String(Number(value.toFixed(3)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isIntegerBetween(
  value: unknown,
  min: number,
  max: number,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

function isNumberBetween(
  value: unknown,
  min: number,
  max: number,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}
