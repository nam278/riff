import { describe, expect, it } from 'vitest';

import {
  GUIDED_STEPS,
  guidedContextLabel,
  guidedRangeSummary,
  guidedStatusLine,
  guidedStep,
  guidedStepIndex,
} from '@/lib/drill-steps';

const baseStatus = {
  step: 'listen' as const,
  phase: 'listening' as const,
  rating: null,
  reviewed: false,
  takeCount: 0,
  nextAvailable: false,
  recorderStage: 'idle' as const,
  recorderError: null,
  micBlocked: false,
  samplePlaying: false,
  playbackStage: 'idle' as const,
  playbackError: null,
  disabledReason: null,
};

describe('guided drill steps', () => {
  it('keeps a range-less card on the A/B step regardless of drill phase', () => {
    expect(guidedStep({ hasRange: false, phase: 'idle' })).toBe('choose-riff');
    expect(guidedStep({ hasRange: false, phase: 'listening' })).toBe(
      'choose-riff',
    );
  });

  it('maps the drill phases to the three-step card', () => {
    expect(guidedStep({ hasRange: true, phase: 'idle' })).toBe('listen');
    expect(guidedStep({ hasRange: true, phase: 'next' })).toBe('listen');
    expect(guidedStep({ hasRange: true, phase: 'listening' })).toBe('listen');
    expect(guidedStep({ hasRange: true, phase: 'loop' })).toBe('listen');
    expect(guidedStep({ hasRange: true, phase: 'recording' })).toBe('record');
    expect(guidedStep({ hasRange: true, phase: 'take2' })).toBe('record');
    expect(guidedStep({ hasRange: true, phase: 'reviewing' })).toBe('compare');
    expect(guidedStep({ hasRange: true, phase: 'rated' })).toBe('rated');
    expect(guidedStep({ hasRange: true, phase: 'error' })).toBe('error');
  });

  it('marks the current step index and keeps rated on the compare step', () => {
    expect(guidedStepIndex('listen')).toBe(0);
    expect(guidedStepIndex('record')).toBe(1);
    expect(guidedStepIndex('compare')).toBe(2);
    expect(guidedStepIndex('rated')).toBe(2);
    expect(guidedStepIndex('choose-riff')).toBeNull();
    expect(guidedStepIndex('error')).toBeNull();
  });

  it('uses the three learner-facing step labels', () => {
    expect(GUIDED_STEPS.map((step) => step.label)).toEqual([
      'Nghe mẫu',
      'Nói lại',
      'So sánh',
    ]);
  });
});

describe('guided card context', () => {
  it('names the sentence position inside the transcript', () => {
    expect(
      guidedContextLabel({
        hasRange: true,
        rangeSource: 'segment',
        activeIndex: 2,
        total: 10,
      }),
    ).toBe('Câu 3/10');
    expect(
      guidedContextLabel({
        hasRange: true,
        rangeSource: 'segment',
        activeIndex: -1,
        total: 10,
      }),
    ).toBe('Câu đang chọn');
  });

  it('names manual ranges and the missing-range state', () => {
    expect(
      guidedContextLabel({
        hasRange: true,
        rangeSource: 'manual',
        activeIndex: 2,
        total: 10,
      }),
    ).toBe('A/B thủ công');
    expect(
      guidedContextLabel({
        hasRange: false,
        rangeSource: null,
        activeIndex: -1,
        total: 0,
      }),
    ).toBe('Chưa chọn câu');
  });

  it('summarises the range with a rounded duration', () => {
    expect(guidedRangeSummary(null)).toBeNull();
    expect(guidedRangeSummary({ startMs: 4000, endMs: 8000 })).toBe(
      '0:04–0:08 · 4s',
    );
  });
});

describe('guided status line', () => {
  it('reports recorder stages before every other state', () => {
    expect(
      guidedStatusLine({ ...baseStatus, recorderStage: 'recording' }),
    ).toBe('Đang thu — bấm Dừng khi nói xong.');
    expect(guidedStatusLine({ ...baseStatus, recorderStage: 'saving' })).toBe(
      'Đang lưu bản ghi…',
    );
    expect(
      guidedStatusLine({
        ...baseStatus,
        recorderStage: 'recording',
        disabledReason: 'Đang quảng cáo — tạm dừng luyện.',
      }),
    ).toBe('Đang thu — bấm Dừng khi nói xong.');
  });

  it('reports the mic block and playback before step guidance', () => {
    expect(guidedStatusLine({ ...baseStatus, micBlocked: true })).toBe(
      'Micro đang bị chặn — mở cài đặt micro để cấp quyền.',
    );
    expect(guidedStatusLine({ ...baseStatus, samplePlaying: true })).toBe(
      'Đang phát mẫu…',
    );
    expect(guidedStatusLine({ ...baseStatus, playbackStage: 'original' })).toBe(
      'Đang phát mẫu…',
    );
    expect(guidedStatusLine({ ...baseStatus, playbackStage: 'take' })).toBe(
      'Đang phát bản của bạn…',
    );
    expect(
      guidedStatusLine({
        ...baseStatus,
        samplePlaying: true,
        disabledReason: 'Đang quảng cáo — tạm dừng luyện.',
      }),
    ).toBe('Đang phát mẫu…');
  });

  it('surfaces a playback failure before step guidance', () => {
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'compare',
        phase: 'reviewing',
        takeCount: 1,
        playbackError: 'Không phát được bản ghi — thử lại.',
      }),
    ).toBe('Không phát được bản ghi — thử lại.');
  });

  it('surfaces the shared disabled reason for blocked video states', () => {
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'choose-riff',
        disabledReason: 'Đang quảng cáo — tạm dừng luyện.',
      }),
    ).toBe('Đang quảng cáo — tạm dừng luyện.');
  });

  it('guides the learner through listen, record, compare and rated', () => {
    expect(guidedStatusLine(baseStatus)).toBe(
      'Bấm Nghe mẫu để nghe câu này một lượt.',
    );
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'record',
        phase: 'recording',
      }),
    ).toBe('Mẫu đã xong — bấm Nói lại khi sẵn sàng.');
    expect(
      guidedStatusLine({ ...baseStatus, step: 'record', phase: 'take2' }),
    ).toBe('Bản 2 — bấm Nói lại khi sẵn sàng.');
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'compare',
        phase: 'reviewing',
        takeCount: 1,
      }),
    ).toBe(
      'Bản ghi đã sẵn sàng — nghe bản của bạn hoặc Nghe lần lượt, rồi chọn Đạt hay Luyện lại.',
    );
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'compare',
        phase: 'reviewing',
        takeCount: 1,
        reviewed: true,
      }),
    ).toBe(
      'Đã nghe bản của bạn — chọn Đạt nếu ổn, hoặc Luyện lại để thử lại.',
    );
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'rated',
        phase: 'rated',
        rating: 'good',
        nextAvailable: true,
      }),
    ).toBe('Đạt — bấm Câu tiếp.');
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'rated',
        phase: 'rated',
        rating: 'good',
        nextAvailable: false,
      }),
    ).toBe('Đạt — đã hết danh sách câu.');
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'rated',
        phase: 'rated',
        rating: 'again',
      }),
    ).toBe('Luyện lại — mở Tuỳ chọn để chọn điểm cần nghe lại.');
  });

  it('names a Permissions-Policy block before the generic mic block', () => {
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'error',
        phase: 'error',
        // A policy-blocked iframe can also report the site permission as
        // denied; the cause is still the page, so it wins over the block copy.
        micBlocked: true,
        recorderError: 'mic-policy-blocked',
      }),
    ).toContain('side panel');
  });

  it('keeps the no-range and mic-error copy explicit', () => {
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'choose-riff',
        phase: 'idle',
      }),
    ).toBe('Chưa có câu để luyện — bấm Đặt A/B để chọn đoạn.');
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'choose-riff',
        phase: 'idle',
        manualDisabled: true,
      }),
    ).toBe('Đang tải phụ đề — chờ một chút rồi bấm Đặt A/B.');
    expect(
      guidedStatusLine({
        ...baseStatus,
        step: 'error',
        phase: 'error',
        micBlocked: true,
      }),
    ).toBe('Micro đang bị chặn — mở cài đặt micro để cấp quyền.');
  });
});
