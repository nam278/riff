import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PAGE_SUBTITLE_STYLE,
  PAGE_SUBTITLE_FONT_FAMILIES,
  PAGE_SUBTITLE_FONT_STACKS,
  createDefaultPageSubtitleStyle,
  hexToRgba,
  isPageSubtitleStyle,
  pageSubtitleEdgeShadow,
  resolvePageSubtitleStyle,
  samePageSubtitleStyle,
  type PageSubtitleStyle,
} from '@/lib/page-subtitle-style';

const AUTO_OVERLAY_SHADOW =
  '0 0.08em 0.12em rgba(0, 0, 0, 0.9), 0 0.14em 0.35em rgba(0, 0, 0, 0.7), 0 0.3em 0.7em rgba(0, 0, 0, 0.45)';

function style(overrides: Partial<PageSubtitleStyle> = {}): PageSubtitleStyle {
  return {
    ...createDefaultPageSubtitleStyle(),
    ...overrides,
  };
}

describe('page subtitle style defaults', () => {
  it('defaults to the YouTube-style drop shadow before any customisation', () => {
    expect(DEFAULT_PAGE_SUBTITLE_STYLE).toEqual({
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
    });
  });

  it('returns a fresh nested object each time', () => {
    const first = createDefaultPageSubtitleStyle();
    const second = createDefaultPageSubtitleStyle();
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.en).not.toBe(second.en);
    expect(first.background).not.toBe(second.background);
  });

  it('keeps the canonical default frozen', () => {
    expect(Object.isFrozen(DEFAULT_PAGE_SUBTITLE_STYLE)).toBe(true);
    expect(Object.isFrozen(DEFAULT_PAGE_SUBTITLE_STYLE.en)).toBe(true);
    expect(Object.isFrozen(DEFAULT_PAGE_SUBTITLE_STYLE.vi)).toBe(true);
    expect(Object.isFrozen(DEFAULT_PAGE_SUBTITLE_STYLE.background)).toBe(true);
    expect(DEFAULT_PAGE_SUBTITLE_STYLE.en).not.toBe(
      createDefaultPageSubtitleStyle().en,
    );
  });

  it('lists the five font presets with concrete stacks', () => {
    expect(PAGE_SUBTITLE_FONT_FAMILIES).toEqual([
      'youtube',
      'nunito',
      'bangers',
      'serif',
      'mono',
    ]);
    expect(PAGE_SUBTITLE_FONT_STACKS.youtube).toContain('Roboto');
    expect(PAGE_SUBTITLE_FONT_STACKS.nunito).toContain('Nunito Variable');
    expect(PAGE_SUBTITLE_FONT_STACKS.bangers).toContain('Bangers');
    expect(PAGE_SUBTITLE_FONT_STACKS.serif).toContain('Georgia');
    expect(PAGE_SUBTITLE_FONT_STACKS.mono).toContain('monospace');
  });
});

describe('resolvePageSubtitleStyle', () => {
  it('resolves the overlay to the YouTube-style drop shadow', () => {
    const resolved = resolvePageSubtitleStyle(
      createDefaultPageSubtitleStyle(),
      'in-video',
      'light',
    );

    expect(resolved).toEqual({
      en: {
        color: '#ffffff',
        fontFamily: PAGE_SUBTITLE_FONT_STACKS.youtube,
        fontWeight: 500,
        fontStyle: 'normal',
        sizeScale: 1,
        edge: 'drop-shadow',
        textShadow: AUTO_OVERLAY_SHADOW,
      },
      vi: {
        color: '#ffffff',
        fontFamily: PAGE_SUBTITLE_FONT_STACKS.youtube,
        fontWeight: 400,
        fontStyle: 'normal',
        sizeScale: 1,
        edge: 'drop-shadow',
        textShadow: AUTO_OVERLAY_SHADOW,
      },
      background: {
        background: 'transparent',
        borderColor: null,
      },
    });
  });

  it('resolves the v1.16 row against the YouTube theme', () => {
    const light = resolvePageSubtitleStyle(
      createDefaultPageSubtitleStyle(),
      'below',
      'light',
    );
    expect(light.en.color).toBe('#0f0f0f');
    expect(light.vi.color).toBe('#606060');
    expect(light.en.edge).toBe('none');
    expect(light.vi.edge).toBe('none');
    expect(light.en.textShadow).toBe('none');
    expect(light.vi.textShadow).toBe('none');
    expect(light.background).toEqual({
      background: '#ffffff',
      borderColor: null,
    });

    const dark = resolvePageSubtitleStyle(
      createDefaultPageSubtitleStyle(),
      'below',
      'dark',
    );
    expect(dark.en.color).toBe('#f1f1f1');
    expect(dark.vi.color).toBe('#aaaaaa');
    expect(dark.background).toEqual({
      background: '#0f0f0f',
      borderColor: null,
    });
  });

  it('keeps the VI row auto colour muted like v1.16', () => {
    const light = resolvePageSubtitleStyle(
      createDefaultPageSubtitleStyle(),
      'below',
      'light',
    );
    const dark = resolvePageSubtitleStyle(
      createDefaultPageSubtitleStyle(),
      'below',
      'dark',
    );

    expect(light.en.color).toBe('#0f0f0f');
    expect(light.vi.color).toBe('#606060');
    expect(dark.en.color).toBe('#f1f1f1');
    expect(dark.vi.color).toBe('#aaaaaa');
  });

  it('lets a custom line colour override auto on both surfaces', () => {
    const custom = style();
    custom.en = { ...custom.en, color: '#ffcc00' };
    custom.vi = { ...custom.vi, color: '#00AAFF' };

    for (const surface of ['in-video', 'below'] as const) {
      const resolved = resolvePageSubtitleStyle(custom, surface, 'light');
      expect(resolved.en.color).toBe('#ffcc00');
      expect(resolved.vi.color).toBe('#00AAFF');
    }
  });

  it('keeps auto text white when a custom background is active', () => {
    const custom = style({
      background: { mode: 'custom', color: '#112233', opacity: 50 },
    });

    for (const surface of ['in-video', 'below'] as const) {
      for (const theme of ['light', 'dark'] as const) {
        const resolved = resolvePageSubtitleStyle(custom, surface, theme);
        expect(resolved.en.color).toBe('#ffffff');
        expect(resolved.vi.color).toBe('#ffffff');
      }
    }
  });

  it('still honours an explicit colour over a custom background', () => {
    const custom = style({
      background: { mode: 'custom', color: '#112233', opacity: 50 },
    });
    custom.en = { ...custom.en, color: '#ffcc00' };

    const resolved = resolvePageSubtitleStyle(custom, 'below', 'light');
    expect(resolved.en.color).toBe('#ffcc00');
    expect(resolved.vi.color).toBe('#ffffff');
  });

  it('resolves a custom background to rgba and hides the row border', () => {
    const custom = style({
      background: { mode: 'custom', color: '#112233', opacity: 50 },
    });

    for (const surface of ['in-video', 'below'] as const) {
      const resolved = resolvePageSubtitleStyle(custom, surface, 'light');
      expect(resolved.background).toEqual({
        background: 'rgba(17, 34, 51, 0.5)',
        borderColor: 'transparent',
      });
    }
  });

  it('maps font weight, italic, family and size percent', () => {
    const custom = style();
    custom.en = {
      ...custom.en,
      fontFamily: 'bangers',
      fontWeight: 900,
      italic: true,
      sizePercent: 160,
    };
    custom.vi = {
      ...custom.vi,
      fontFamily: 'mono',
      fontWeight: 300,
      italic: false,
      sizePercent: 75,
    };

    const resolved = resolvePageSubtitleStyle(custom, 'below', 'light');
    expect(resolved.en).toMatchObject({
      fontFamily: PAGE_SUBTITLE_FONT_STACKS.bangers,
      fontWeight: 900,
      fontStyle: 'italic',
      sizeScale: 1.6,
    });
    expect(resolved.vi).toMatchObject({
      fontFamily: PAGE_SUBTITLE_FONT_STACKS.mono,
      fontWeight: 300,
      fontStyle: 'normal',
      sizeScale: 0.75,
    });
  });
});

describe('pageSubtitleEdgeShadow', () => {
  it('turns the edge off at zero, none, and auto on the row', () => {
    expect(pageSubtitleEdgeShadow('drop-shadow', 0)).toBe('none');
    expect(pageSubtitleEdgeShadow('none', 60)).toBe('none');
    const auto = resolvePageSubtitleStyle(
      createDefaultPageSubtitleStyle(),
      'below',
      'light',
    );
    expect(auto.en.edge).toBe('none');
    expect(auto.en.textShadow).toBe('none');
  });

  it('uses the YouTube drop shadow at the 60 baseline', () => {
    expect(pageSubtitleEdgeShadow('drop-shadow', 60)).toBe(
      AUTO_OVERLAY_SHADOW,
    );
    const auto = resolvePageSubtitleStyle(
      createDefaultPageSubtitleStyle(),
      'in-video',
      'light',
    );
    expect(auto.en.textShadow).toBe(AUTO_OVERLAY_SHADOW);
  });

  it('scales the black intensity above and below the baseline', () => {
    expect(pageSubtitleEdgeShadow('drop-shadow', 100)).toBe(
      '0 0.08em 0.12em rgba(0, 0, 0, 1), 0 0.14em 0.35em rgba(0, 0, 0, 1), 0 0.3em 0.7em rgba(0, 0, 0, 0.75)',
    );
    expect(pageSubtitleEdgeShadow('drop-shadow', 30)).toBe(
      '0 0.08em 0.12em rgba(0, 0, 0, 0.45), 0 0.14em 0.35em rgba(0, 0, 0, 0.35), 0 0.3em 0.7em rgba(0, 0, 0, 0.225)',
    );
  });

  it.each([
    [
      'raised',
      '0 0.05em 0 rgba(0, 0, 0, 0.95), 0 0.1em 0 rgba(0, 0, 0, 0.8), 0 0.16em 0.12em rgba(0, 0, 0, 0.6), 0 0.28em 0.5em rgba(0, 0, 0, 0.35)',
    ],
    [
      'depressed',
      '0 -0.05em 0 rgba(0, 0, 0, 0.95), 0 -0.1em 0 rgba(0, 0, 0, 0.8), 0 -0.16em 0.12em rgba(0, 0, 0, 0.6), 0 -0.28em 0.5em rgba(0, 0, 0, 0.35)',
    ],
    [
      'outline',
      '-0.06em -0.06em 0 rgba(0, 0, 0, 0.95), 0.06em -0.06em 0 rgba(0, 0, 0, 0.95), -0.06em 0.06em 0 rgba(0, 0, 0, 0.95), 0.06em 0.06em 0 rgba(0, 0, 0, 0.95), 0 0.2em 0.3em rgba(0, 0, 0, 0.45)',
    ],
  ] as const)('maps the %s edge', (edge, expected) => {
    expect(pageSubtitleEdgeShadow(edge, 60)).toBe(expected);
  });

  it('lets a custom edge override the auto mapping on both surfaces', () => {
    const custom = style();
    custom.en = { ...custom.en, edge: 'outline', shadow: 60 };
    custom.vi = { ...custom.vi, edge: 'raised', shadow: 60 };

    const overlay = resolvePageSubtitleStyle(custom, 'in-video', 'light');
    const row = resolvePageSubtitleStyle(custom, 'below', 'light');

    expect(overlay.en.edge).toBe('outline');
    expect(overlay.en.textShadow).toContain('-0.06em');
    expect(row.vi.edge).toBe('raised');
    expect(row.vi.textShadow).toContain('0.05em');
  });

  it('seeds auto intensity for a concrete edge on the row', () => {
    const custom = style();
    custom.en = { ...custom.en, edge: 'raised' };

    const row = resolvePageSubtitleStyle(custom, 'below', 'light');

    expect(row.en.edge).toBe('raised');
    expect(row.en.textShadow).toContain('0.05em');
    expect(row.en.textShadow).not.toBe('none');
  });
});

describe('hexToRgba', () => {
  it('converts a hex colour and opacity percentage to rgba', () => {
    expect(hexToRgba('#112233', 50)).toBe('rgba(17, 34, 51, 0.5)');
    expect(hexToRgba('#FFFFFF', 0)).toBe('rgba(255, 255, 255, 0)');
    expect(hexToRgba('#000000', 100)).toBe('rgba(0, 0, 0, 1)');
  });
});

describe('isPageSubtitleStyle', () => {
  it('accepts complete defaults', () => {
    expect(isPageSubtitleStyle(createDefaultPageSubtitleStyle())).toBe(true);
  });

  it('rejects missing or malformed nested fields', () => {
    const base = createDefaultPageSubtitleStyle();
    expect(isPageSubtitleStyle(null)).toBe(false);
    expect(isPageSubtitleStyle({ ...base, en: null })).toBe(false);
    expect(
      isPageSubtitleStyle({
        ...base,
        en: { ...base.en, fontFamily: 'comic' },
      }),
    ).toBe(false);
    expect(
      isPageSubtitleStyle({
        ...base,
        en: { ...base.en, fontWeight: 250 },
      }),
    ).toBe(false);
    expect(
      isPageSubtitleStyle({
        ...base,
        vi: { ...base.vi, sizePercent: 161 },
      }),
    ).toBe(false);
    expect(
      isPageSubtitleStyle({
        ...base,
        vi: { ...base.vi, shadow: 101 },
      }),
    ).toBe(false);
    expect(
      isPageSubtitleStyle({
        ...base,
        en: { ...base.en, edge: 'neon' },
      }),
    ).toBe(false);
    expect(
      isPageSubtitleStyle({
        ...base,
        en: { ...base.en, color: 'red' },
      }),
    ).toBe(false);
    expect(
      isPageSubtitleStyle({
        ...base,
        background: { ...base.background, mode: 'off' },
      }),
    ).toBe(false);
    expect(
      isPageSubtitleStyle({
        ...base,
        background: { ...base.background, color: '#12345' },
      }),
    ).toBe(false);
    expect(
      isPageSubtitleStyle({
        ...base,
        background: { ...base.background, opacity: 101 },
      }),
    ).toBe(false);
    const { background: _background, ...withoutBackground } = base;
    expect(isPageSubtitleStyle(withoutBackground)).toBe(false);
  });
});

describe('samePageSubtitleStyle', () => {
  it('compares every nested field', () => {
    const base = createDefaultPageSubtitleStyle();
    expect(samePageSubtitleStyle(base, createDefaultPageSubtitleStyle())).toBe(
      true,
    );
    expect(
      samePageSubtitleStyle(base, {
        ...base,
        en: { ...base.en, fontWeight: 700 },
      }),
    ).toBe(false);
    expect(
      samePageSubtitleStyle(base, {
        ...base,
        vi: { ...base.vi, italic: true },
      }),
    ).toBe(false);
    expect(
      samePageSubtitleStyle(base, {
        ...base,
        en: { ...base.en, edge: 'outline' },
      }),
    ).toBe(false);
    expect(
      samePageSubtitleStyle(base, {
        ...base,
        background: { ...base.background, mode: 'custom' },
      }),
    ).toBe(false);
  });
});
