import type { CSSProperties } from 'react';

import {
  pageSubtitlePreviewBorderColor,
  pageSubtitlePreviewFontSize,
  type PageSubtitleLineId,
} from '@/features/page-subtitle/page-subtitle-settings-view';
import {
  PAGE_SUBTITLE_OVERLAY_VI_OPACITY,
  resolvePageSubtitleStyle,
  type PageSubtitleResolvedTheme,
  type PageSubtitleStyle,
  type PageSubtitleSurface,
} from '@/lib/page-subtitle-style';

const SAMPLE_EN = 'The early bird catches the worm.';
const SAMPLE_VI = 'Chim dậy sớm bắt được sâu.';

function lineStyle(
  style: PageSubtitleStyle,
  surface: PageSubtitleSurface,
  theme: PageSubtitleResolvedTheme,
  line: PageSubtitleLineId,
): CSSProperties {
  const resolved = resolvePageSubtitleStyle(style, surface, theme)[line];
  const overlayVi = surface === 'in-video' && line === 'vi';
  return {
    color: resolved.color,
    fontFamily: resolved.fontFamily,
    fontWeight: resolved.fontWeight,
    fontStyle: resolved.fontStyle,
    fontSize: `${pageSubtitlePreviewFontSize(
      surface,
      line,
      resolved.sizeScale,
    )}px`,
    lineHeight: 1.4,
    textShadow: resolved.textShadow,
    ...(overlayVi ? { opacity: PAGE_SUBTITLE_OVERLAY_VI_OPACITY } : {}),
  };
}

/**
 * Representative caption sample for the current style and surface. It never
 * reads the active video or translation, so the preview is stable while the
 * learner tunes the controls.
 */
export function PageSubtitlePreview({
  style,
  surface,
  theme,
}: {
  style: PageSubtitleStyle;
  surface: PageSubtitleSurface;
  theme: PageSubtitleResolvedTheme;
}) {
  const resolved = resolvePageSubtitleStyle(style, surface, theme);
  const enStyle = lineStyle(style, surface, theme, 'en');
  const viStyle = lineStyle(style, surface, theme, 'vi');

  if (surface === 'in-video') {
    return (
      <div
        aria-label="Xem trước phụ đề trong video"
        className="overflow-hidden rounded-lg border-2 border-foreground"
        role="img"
      >
        <div
          className="flex min-h-36 flex-col justify-end pt-10"
          style={{
            background:
              'linear-gradient(160deg, #334155 0%, #1e293b 45%, #0f172a 100%)',
          }}
        >
          <div
            className="px-3 pb-5 text-center"
            style={{ background: resolved.background.background }}
          >
            <p className="m-0" style={enStyle}>
              {SAMPLE_EN}
            </p>
            <p className="m-0 mt-0.5" style={viStyle}>
              {SAMPLE_VI}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-label="Xem trước thanh phụ đề dưới video"
      className="overflow-hidden rounded-lg border-2 border-foreground bg-muted"
      role="img"
    >
      <div className="flex min-h-36 flex-col justify-end">
        <div
          className="px-3 py-3 text-center"
          style={{
            background: resolved.background.background,
            borderBottom: `1px solid ${pageSubtitlePreviewBorderColor(
              resolved.background.borderColor,
              theme,
            )}`,
          }}
        >
          <p className="m-0" style={enStyle}>
            {SAMPLE_EN}
          </p>
          <p className="m-0 mt-0.5" style={viStyle}>
            {SAMPLE_VI}
          </p>
        </div>
      </div>
    </div>
  );
}
