import { describe, expect, it } from 'vitest';

import { pickActiveTake, pruneTakeSelection } from '@/app/sidepanel/rules';
import type { Take } from '@/lib/recorder';

function take(id: number): Take {
  return {
    id,
    blob: new Blob(['voice'], { type: 'audio/webm' }),
    url: `blob:riff-${id}`,
    durationMs: 3_000 + id,
  };
}

const take1 = take(1);
const take2 = take(2);

describe('take selection', () => {
  it('defaults to the newest take', () => {
    expect(pickActiveTake([], null)).toBeNull();
    expect(pickActiveTake([take1], null)).toBe(take1);
    expect(pickActiveTake([take1, take2], null)).toBe(take2);
  });

  it('keeps an explicit selection while that take still exists', () => {
    expect(pickActiveTake([take1, take2], 1)).toBe(take1);
    expect(pickActiveTake([take1, take2], 2)).toBe(take2);
  });

  it('falls back to the newest take when the selection is stale', () => {
    expect(pickActiveTake([take1, take2], 99)).toBe(take2);
  });

  it('prunes a selection when its take is cleared', () => {
    expect(pruneTakeSelection(1, [take1, take2])).toBe(1);
    expect(pruneTakeSelection(2, [take1])).toBeNull();
    expect(pruneTakeSelection(null, [take1])).toBeNull();
  });
});
