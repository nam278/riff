import { describe, expect, it } from 'vitest';

import { headerProgress } from '@/features/session/header-progress';

describe('headerProgress', () => {
  it('shows practice progress in Luyện', () => {
    expect(
      headerProgress({
        drill: true,
        dictation: false,
        practiced: 3,
        riffCount: 12,
        attempted: 9,
        total: 20,
      }),
    ).toEqual({
      value: 3,
      total: 12,
      label: 'Đã luyện',
      ariaLabel: 'Đã luyện 3 trên 12 câu',
      icon: 'captions',
    });
  });

  it('has no strip in Xem', () => {
    expect(
      headerProgress({
        drill: false,
        dictation: false,
        practiced: 3,
        riffCount: 12,
        attempted: 9,
        total: 20,
      }),
    ).toBeNull();
  });

  it('switches Nghe chép to the dictation session counts', () => {
    expect(
      headerProgress({
        drill: false,
        dictation: true,
        practiced: 11,
        riffCount: 40,
        attempted: 4,
        total: 18,
      }),
    ).toEqual({
      value: 4,
      total: 18,
      label: 'Đã chép',
      ariaLabel: 'Đã chép 4 trên 18 câu',
      icon: 'headphones',
    });
  });

  it('starts at zero with no sentences', () => {
    expect(
      headerProgress({
        drill: false,
        dictation: true,
        practiced: 0,
        riffCount: 0,
        attempted: 0,
        total: 0,
      }),
    ).toEqual({
      value: 0,
      total: 0,
      label: 'Đã chép',
      ariaLabel: 'Đã chép 0 trên 0 câu',
      icon: 'headphones',
    });
  });
});
