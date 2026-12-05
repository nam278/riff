import { describe, expect, it } from 'vitest';

import {
  PAGE_SUBTITLE_AUTO_BACKGROUND_HINT,
  PAGE_SUBTITLE_BANGERS_HINT,
  PAGE_SUBTITLE_CUSTOM_BACKGROUND_HINT,
  PAGE_SUBTITLE_CUSTOM_MODE_OPTIONS,
  PAGE_SUBTITLE_EDGE_HINT,
  PAGE_SUBTITLE_EDGE_OPTIONS,
  PAGE_SUBTITLE_FONT_OPTIONS,
  PAGE_SUBTITLE_LINE_LABELS,
  PAGE_SUBTITLE_OPACITY_STEP,
  PAGE_SUBTITLE_PREVIEW_BASE_PX,
  PAGE_SUBTITLE_ROW_BORDER_FALLBACK,
  PAGE_SUBTITLE_SHADOW_STEP,
  PAGE_SUBTITLE_SIZE_STEP,
  PAGE_SUBTITLE_WEIGHT_STEP,
  lineColorMode,
  lineShadowMode,
  normalizePageSubtitleHexDraft,
  pageSubtitleFontHint,
  pageSubtitlePreviewBorderColor,
  pageSubtitlePreviewFontSize,
  patchBackground,
  patchLineStyle,
  resetLineStyle,
  resetPageSubtitleStyle,
  resolveLineEdge,
  setBackgroundMode,
  setLineColorMode,
  setLineEdge,
  setLineShadowMode,
} from '@/features/page-subtitle/page-subtitle-settings-view';
import {
  PAGE_SUBTITLE_AUTO_SHADOW,
  PAGE_SUBTITLE_EDGE_SEED,
  PAGE_SUBTITLE_FONT_FAMILIES,
  PAGE_SUBTITLE_OPACITY_MAX,
  PAGE_SUBTITLE_OPACITY_MIN,
  PAGE_SUBTITLE_OVERLAY_VI_OPACITY,
  PAGE_SUBTITLE_SHADOW_MAX,
  PAGE_SUBTITLE_SHADOW_MIN,
  PAGE_SUBTITLE_SIZE_MAX,
  PAGE_SUBTITLE_SIZE_MIN,
  PAGE_SUBTITLE_WEIGHT_MAX,
  PAGE_SUBTITLE_WEIGHT_MIN,
  createDefaultPageSubtitleStyle,
  resolvePageSubtitleStyle,
  type PageSubtitleStyle,
} from '@/lib/page-subtitle-style';

function style(): PageSubtitleStyle {
  return createDefaultPageSubtitleStyle();
}

describe('page subtitle font presets', () => {
  it('lists the five presets in schema order with readable labels', () => {
    expect(PAGE_SUBTITLE_FONT_OPTIONS.map((option) => option.value)).toEqual(
      PAGE_SUBTITLE_FONT_FAMILIES,
    );
    expect(PAGE_SUBTITLE_FONT_OPTIONS).toEqual([
      { value: 'youtube', label: 'YouTube (Roboto)' },
      { value: 'nunito', label: 'Nunito' },
      { value: 'bangers', label: 'Bangers' },
      { value: 'serif', label: 'Serif' },
      { value: 'mono', label: 'Mono' },
    ]);
  });

  it('labels the two lines and the auto/custom modes in Vietnamese', () => {
    expect(PAGE_SUBTITLE_LINE_LABELS).toEqual({
      en: 'Tiếng Anh',
      vi: 'Tiếng Việt',
    });
    expect(PAGE_SUBTITLE_CUSTOM_MODE_OPTIONS).toEqual([
      { value: 'auto', label: 'Tự động' },
      { value: 'custom', label: 'Tuỳ chỉnh' },
    ]);
  });
});

describe('control bounds and preview constants', () => {
  it('uses the shared style bounds with 100/5/5 steps', () => {
    expect(PAGE_SUBTITLE_WEIGHT_STEP).toBe(100);
    expect(PAGE_SUBTITLE_SIZE_STEP).toBe(5);
    expect(PAGE_SUBTITLE_SHADOW_STEP).toBe(5);
    expect(PAGE_SUBTITLE_WEIGHT_MIN).toBe(300);
    expect(PAGE_SUBTITLE_WEIGHT_MAX).toBe(900);
    expect(PAGE_SUBTITLE_SIZE_MIN).toBe(75);
    expect(PAGE_SUBTITLE_SIZE_MAX).toBe(160);
    expect(PAGE_SUBTITLE_SHADOW_MIN).toBe(0);
    expect(PAGE_SUBTITLE_SHADOW_MAX).toBe(100);
  });

  it('keeps representative base sizes and the v1.16 VI opacity', () => {
    expect(PAGE_SUBTITLE_PREVIEW_BASE_PX).toEqual({
      'in-video': { en: 22, vi: 17 },
      below: { en: 18, vi: 14 },
    });
    expect(PAGE_SUBTITLE_OVERLAY_VI_OPACITY).toBe(0.92);
    expect(PAGE_SUBTITLE_AUTO_SHADOW).toEqual({ 'in-video': 60, below: 0 });
  });

  it('scales the representative base size by the line size scale', () => {
    expect(pageSubtitlePreviewFontSize('in-video', 'en', 1)).toBe(22);
    expect(pageSubtitlePreviewFontSize('in-video', 'vi', 1)).toBe(17);
    expect(pageSubtitlePreviewFontSize('below', 'en', 1)).toBe(18);
    expect(pageSubtitlePreviewFontSize('below', 'vi', 1)).toBe(14);
    expect(pageSubtitlePreviewFontSize('in-video', 'en', 1.6)).toBeCloseTo(
      35.2,
    );
    expect(pageSubtitlePreviewFontSize('below', 'vi', 0.75)).toBeCloseTo(
      10.5,
    );
  });

  it('uses the theme 10%-layer border only when the row has no custom one', () => {
    expect(PAGE_SUBTITLE_ROW_BORDER_FALLBACK).toEqual({
      light: 'rgba(0, 0, 0, 0.1)',
      dark: 'rgba(255, 255, 255, 0.16)',
    });
    expect(pageSubtitlePreviewBorderColor(null, 'light')).toBe(
      'rgba(0, 0, 0, 0.1)',
    );
    expect(pageSubtitlePreviewBorderColor(null, 'dark')).toBe(
      'rgba(255, 255, 255, 0.16)',
    );
    expect(pageSubtitlePreviewBorderColor('transparent', 'light')).toBe(
      'transparent',
    );
    expect(
      pageSubtitlePreviewBorderColor('rgba(17, 34, 51, 0.5)', 'dark'),
    ).toBe('rgba(17, 34, 51, 0.5)');
  });
});

describe('patchLineStyle', () => {
  it('updates one line and keeps the sibling line and background', () => {
    const base = style();
    const next = patchLineStyle(base, 'en', { fontWeight: 700, italic: true });

    expect(next.en.fontWeight).toBe(700);
    expect(next.en.italic).toBe(true);
    expect(next.en).not.toBe(base.en);
    expect(next.vi).toBe(base.vi);
    expect(next.background).toBe(base.background);
    expect(base.en.fontWeight).toBe(500);
  });

  it('clamps numeric values to the shared bounds', () => {
    const high = patchLineStyle(style(), 'en', {
      fontWeight: 1200,
      sizePercent: 300,
      shadow: 140,
    });
    expect(high.en.fontWeight).toBe(PAGE_SUBTITLE_WEIGHT_MAX);
    expect(high.en.sizePercent).toBe(PAGE_SUBTITLE_SIZE_MAX);
    expect(high.en.shadow).toBe(PAGE_SUBTITLE_SHADOW_MAX);

    const low = patchLineStyle(style(), 'vi', {
      fontWeight: 100,
      sizePercent: 10,
      shadow: -10,
    });
    expect(low.vi.fontWeight).toBe(PAGE_SUBTITLE_WEIGHT_MIN);
    expect(low.vi.sizePercent).toBe(PAGE_SUBTITLE_SIZE_MIN);
    expect(low.vi.shadow).toBe(PAGE_SUBTITLE_SHADOW_MIN);
  });

  it('keeps the current number when a patch is not finite', () => {
    const next = patchLineStyle(style(), 'en', {
      fontWeight: Number.NaN,
      sizePercent: Number.POSITIVE_INFINITY,
    });
    expect(next.en.fontWeight).toBe(500);
    expect(next.en.sizePercent).toBe(100);
  });

  it('ignores invalid colour patches so bad hex never reaches storage', () => {
    expect(patchLineStyle(style(), 'en', { color: 'red' }).en.color).toBe(
      'auto',
    );
    expect(patchLineStyle(style(), 'en', { color: '#12345' }).en.color).toBe(
      'auto',
    );
    expect(
      patchLineStyle(style(), 'vi', { color: '#A1B2C3' }).vi.color,
    ).toBe('#A1B2C3');
    expect(patchLineStyle(style(), 'vi', { color: 'auto' }).vi.color).toBe(
      'auto',
    );
  });
});

describe('colour mode transitions', () => {
  it('reports auto until a concrete colour is stored', () => {
    expect(lineColorMode(style().en)).toBe('auto');
    expect(
      lineColorMode(patchLineStyle(style(), 'en', { color: '#ffcc00' }).en),
    ).toBe('custom');
  });

  it('seeds the resolved auto colour for the previewed surface and line', () => {
    const cases = [
      { surface: 'in-video', theme: 'light', en: '#ffffff', vi: '#ffffff' },
      { surface: 'in-video', theme: 'dark', en: '#ffffff', vi: '#ffffff' },
      { surface: 'below', theme: 'light', en: '#0f0f0f', vi: '#606060' },
      { surface: 'below', theme: 'dark', en: '#f1f1f1', vi: '#aaaaaa' },
    ] as const;

    for (const item of cases) {
      const en = setLineColorMode(
        style(),
        'en',
        'custom',
        item.surface,
        item.theme,
      );
      expect(en.en.color).toBe(item.en);
      expect(en.vi.color).toBe('auto');

      const vi = setLineColorMode(
        style(),
        'vi',
        'custom',
        item.surface,
        item.theme,
      );
      expect(vi.vi.color).toBe(item.vi);
      expect(vi.en.color).toBe('auto');
    }
  });

  it('seeds white when a custom background forces auto text to white', () => {
    const base = style();
    base.background = { mode: 'custom', color: '#112233', opacity: 50 };

    const next = setLineColorMode(base, 'en', 'custom', 'below', 'light');
    expect(next.en.color).toBe('#ffffff');
  });

  it('stores auto again when the mode returns to automatic', () => {
    const custom = patchLineStyle(style(), 'en', { color: '#ffcc00' });
    const next = setLineColorMode(custom, 'en', 'auto', 'in-video', 'light');
    expect(next.en.color).toBe('auto');
    expect(next.en.fontWeight).toBe(500);
  });

  it('leaves an existing custom colour untouched', () => {
    const custom = patchLineStyle(style(), 'en', { color: '#ffcc00' });
    const next = setLineColorMode(custom, 'en', 'custom', 'below', 'light');
    expect(next.en.color).toBe('#ffcc00');
  });
});

describe('shadow mode transitions', () => {
  it('reports auto until a concrete level is stored', () => {
    expect(lineShadowMode(style().en)).toBe('auto');
    expect(
      lineShadowMode(patchLineStyle(style(), 'en', { shadow: 40 }).en),
    ).toBe('custom');
  });

  it('seeds 60 on the overlay and 0 on the row, matching auto', () => {
    expect(
      setLineShadowMode(style(), 'en', 'custom', 'in-video').en.shadow,
    ).toBe(60);
    expect(
      setLineShadowMode(style(), 'en', 'custom', 'below').en.shadow,
    ).toBe(0);
  });

  it('seeds the concrete-edge baseline on the row', () => {
    const raised = patchLineStyle(setLineEdge(style(), 'en', 'raised'), 'en', {
      shadow: 'auto',
    });

    expect(
      setLineShadowMode(raised, 'en', 'custom', 'below').en.shadow,
    ).toBe(PAGE_SUBTITLE_EDGE_SEED);
  });

  it('stores auto again and keeps an existing custom level', () => {
    const custom = patchLineStyle(style(), 'en', { shadow: 35 });
    expect(
      setLineShadowMode(custom, 'en', 'auto', 'in-video').en.shadow,
    ).toBe('auto');
    expect(
      setLineShadowMode(custom, 'en', 'custom', 'in-video').en.shadow,
    ).toBe(35);
  });
});

describe('edge style transitions', () => {
  it('lists the YouTube-style edge presets in schema order', () => {
    expect(PAGE_SUBTITLE_EDGE_OPTIONS).toEqual([
      { value: 'auto', label: 'Tự động' },
      { value: 'none', label: 'Không' },
      { value: 'drop-shadow', label: 'Đổ bóng' },
      { value: 'raised', label: 'Nổi' },
      { value: 'depressed', label: 'Chìm' },
      { value: 'outline', label: 'Viền' },
    ]);
    expect(PAGE_SUBTITLE_EDGE_HINT).toContain('Đổ bóng');
    expect(PAGE_SUBTITLE_EDGE_SEED).toBe(60);
  });

  it('resolves auto to Drop Shadow in-video and None on the row', () => {
    expect(resolveLineEdge(style(), 'en', 'in-video', 'light')).toBe(
      'drop-shadow',
    );
    expect(resolveLineEdge(style(), 'en', 'below', 'light')).toBe('none');
  });

  it('stores a custom edge and seeds a visible intensity for both surfaces', () => {
    const raised = setLineEdge(style(), 'en', 'raised');

    expect(raised.en.edge).toBe('raised');
    expect(raised.en.shadow).toBe(PAGE_SUBTITLE_EDGE_SEED);
    expect(raised.vi.edge).toBe('auto');
  });

  it('keeps the stored intensity for none and auto', () => {
    const custom = patchLineStyle(style(), 'en', {
      edge: 'raised',
      shadow: 35,
    });
    const none = setLineEdge(custom, 'en', 'none');
    const auto = setLineEdge(none, 'en', 'auto');

    expect(none.en.edge).toBe('none');
    expect(none.en.shadow).toBe(35);
    expect(auto.en.edge).toBe('auto');
    expect(auto.en.shadow).toBe(35);
  });

  it('ignores an invalid edge patch', () => {
    expect(
      patchLineStyle(style(), 'en', { edge: 'neon' as never }).en.edge,
    ).toBe('auto');
  });
});

describe('normalizePageSubtitleHexDraft', () => {
  it('accepts six hex digits with or without a leading hash', () => {
    expect(normalizePageSubtitleHexDraft('#AABBCC')).toBe('#aabbcc');
    expect(normalizePageSubtitleHexDraft('aabbcc')).toBe('#aabbcc');
    expect(normalizePageSubtitleHexDraft('  #00ff00  ')).toBe('#00ff00');
  });

  it('rejects malformed drafts instead of committing them', () => {
    expect(normalizePageSubtitleHexDraft('')).toBeNull();
    expect(normalizePageSubtitleHexDraft('red')).toBeNull();
    expect(normalizePageSubtitleHexDraft('#12345')).toBeNull();
    expect(normalizePageSubtitleHexDraft('#1234567')).toBeNull();
    expect(normalizePageSubtitleHexDraft('#gggggg')).toBeNull();
  });
});

describe('background controls', () => {
  it('uses the shared opacity bounds with a 5% step', () => {
    expect(PAGE_SUBTITLE_OPACITY_STEP).toBe(5);
    expect(PAGE_SUBTITLE_OPACITY_MIN).toBe(0);
    expect(PAGE_SUBTITLE_OPACITY_MAX).toBe(100);
  });

  it('switches auto/custom without touching either line', () => {
    const base = style();
    const custom = setBackgroundMode(base, 'custom');

    expect(custom.background).toEqual({
      mode: 'custom',
      color: '#000000',
      opacity: 60,
    });
    expect(custom.background).not.toBe(base.background);
    expect(custom.en).toBe(base.en);
    expect(custom.vi).toBe(base.vi);
    expect(setBackgroundMode(base, 'auto')).toBe(base);
  });

  it('keeps colour and opacity while auto, then restores them on custom', () => {
    const base = style();
    const patched = patchBackground(base, {
      color: '#A1B2C3',
      opacity: 35,
    });

    expect(patched.background.mode).toBe('auto');
    expect(patched.background).toEqual({
      mode: 'auto',
      color: '#A1B2C3',
      opacity: 35,
    });
    expect(patched.en).toBe(base.en);

    const custom = setBackgroundMode(patched, 'custom');
    expect(custom.background).toEqual({
      mode: 'custom',
      color: '#A1B2C3',
      opacity: 35,
    });

    const backToAuto = setBackgroundMode(custom, 'auto');
    expect(backToAuto.background).toEqual({
      mode: 'auto',
      color: '#A1B2C3',
      opacity: 35,
    });
  });

  it('clamps opacity and ignores invalid colours before storage', () => {
    expect(patchBackground(style(), { opacity: 140 }).background.opacity).toBe(
      PAGE_SUBTITLE_OPACITY_MAX,
    );
    expect(patchBackground(style(), { opacity: -5 }).background.opacity).toBe(
      PAGE_SUBTITLE_OPACITY_MIN,
    );
    expect(patchBackground(style(), { opacity: 42.6 }).background.opacity).toBe(
      43,
    );
    expect(
      patchBackground(style(), { opacity: Number.NaN }).background.opacity,
    ).toBe(60);
    expect(patchBackground(style(), { color: 'red' }).background.color).toBe(
      '#000000',
    );
    expect(patchBackground(style(), { color: '#12345' }).background.color).toBe(
      '#000000',
    );
    expect(
      patchBackground(style(), { color: '#112233' }).background.color,
    ).toBe('#112233');
  });

  it('gives custom backgrounds white auto text and a transparent preview border', () => {
    const custom = patchBackground(setBackgroundMode(style(), 'custom'), {
      color: '#112233',
      opacity: 50,
    });

    for (const surface of ['in-video', 'below'] as const) {
      for (const theme of ['light', 'dark'] as const) {
        const resolved = resolvePageSubtitleStyle(custom, surface, theme);
        expect(resolved.en.color).toBe('#ffffff');
        expect(resolved.vi.color).toBe('#ffffff');
        expect(
          pageSubtitlePreviewBorderColor(
            resolved.background.borderColor,
            theme,
          ),
        ).toBe('transparent');
      }
    }
  });

  it('shows an auto hint for auto and a custom hint for custom', () => {
    expect(PAGE_SUBTITLE_AUTO_BACKGROUND_HINT).toContain('trong suốt');
    expect(PAGE_SUBTITLE_CUSTOM_BACKGROUND_HINT).toContain('cả hai');
    expect(PAGE_SUBTITLE_CUSTOM_BACKGROUND_HINT).toContain('màu chữ');
    expect(PAGE_SUBTITLE_AUTO_BACKGROUND_HINT).not.toBe(
      PAGE_SUBTITLE_CUSTOM_BACKGROUND_HINT,
    );
  });
});

describe('reset helpers', () => {
  it('resets only the requested line with fresh defaults', () => {
    const customized = patchLineStyle(
      patchBackground(style(), { mode: 'custom', color: '#112233' }),
      'en',
      {
        fontFamily: 'mono',
        fontWeight: 900,
        italic: true,
        color: '#ffcc00',
        sizePercent: 140,
        shadow: 80,
      },
    );

    const reset = resetLineStyle(customized, 'en');
    expect(reset.en).toEqual(createDefaultPageSubtitleStyle().en);
    expect(reset.en).not.toBe(createDefaultPageSubtitleStyle().en);
    expect(reset.vi).toBe(customized.vi);
    expect(reset.background).toBe(customized.background);
    expect(reset.background.mode).toBe('custom');

    const next = patchLineStyle(reset, 'en', { fontWeight: 700 });
    expect(next.en.fontWeight).toBe(700);
    expect(createDefaultPageSubtitleStyle().en.fontWeight).toBe(500);
  });

  it('resets the VI line without touching EN or the background', () => {
    const customized = patchLineStyle(style(), 'vi', {
      fontFamily: 'serif',
      fontWeight: 300,
      sizePercent: 75,
    });

    const reset = resetLineStyle(customized, 'vi');
    expect(reset.vi).toEqual(createDefaultPageSubtitleStyle().vi);
    expect(reset.en).toBe(customized.en);
    expect(reset.background).toBe(customized.background);
  });

  it('resets both lines and the background to fresh objects', () => {
    const customized = patchBackground(
      patchLineStyle(style(), 'en', { color: '#ffcc00', shadow: 100 }),
      { mode: 'custom', color: '#123456', opacity: 20 },
    );
    expect(customized).not.toEqual(createDefaultPageSubtitleStyle());

    const reset = resetPageSubtitleStyle();
    expect(reset).toEqual(createDefaultPageSubtitleStyle());
    expect(reset).not.toBe(customized);
    expect(reset.en).not.toBe(customized.en);
    expect(reset.vi).not.toBe(customized.vi);
    expect(reset.background).not.toBe(customized.background);
    expect(reset.en).not.toBe(createDefaultPageSubtitleStyle().en);
    expect(Object.keys(reset)).toEqual(['en', 'vi', 'background']);
  });
});

describe('font hints', () => {
  it('shows the Bangers hint only when Bangers is selected', () => {
    expect(pageSubtitleFontHint('bangers')).toBe(PAGE_SUBTITLE_BANGERS_HINT);
    for (const font of PAGE_SUBTITLE_FONT_FAMILIES) {
      if (font !== 'bangers') {
        expect(pageSubtitleFontHint(font)).toBeNull();
      }
    }
  });

  it('explains the 400 weight and browser synthesis', () => {
    expect(PAGE_SUBTITLE_BANGERS_HINT).toContain('400');
    expect(PAGE_SUBTITLE_BANGERS_HINT.toLowerCase()).toContain('trình duyệt');
  });
});
