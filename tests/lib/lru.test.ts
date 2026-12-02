import { describe, expect, it } from 'vitest';

import { lruSet } from '@/lib/lru';

describe('lruSet', () => {
  it('inserts entries and keeps insertion order', () => {
    let store = new Map<string, number>();
    store = lruSet(store, 'a', 1, 3);
    store = lruSet(store, 'b', 2, 3);
    store = lruSet(store, 'c', 3, 3);

    expect([...store.keys()]).toEqual(['a', 'b', 'c']);
    expect(store.get('b')).toBe(2);
  });

  it('touches an existing key to the newest slot without growing', () => {
    let store = new Map<string, number>([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ]);

    store = lruSet(store, 'a', 10, 3);

    expect([...store.keys()]).toEqual(['b', 'c', 'a']);
    expect(store.size).toBe(3);
    expect(store.get('a')).toBe(10);
  });

  it('evicts the least recently used entry above the cap', () => {
    let store = new Map<string, number>([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ]);

    store = lruSet(store, 'd', 4, 3);

    expect([...store.keys()]).toEqual(['b', 'c', 'd']);
    expect(store.has('a')).toBe(false);
  });

  it('never mutates the input map', () => {
    const original = new Map<string, number>([['a', 1]]);
    const next = lruSet(original, 'b', 2, 1);

    expect(original).toEqual(new Map([['a', 1]]));
    expect(next).toEqual(new Map([['b', 2]]));
    expect(next).not.toBe(original);
  });

  it('evicts everything when the cap is zero', () => {
    const next = lruSet(new Map([['a', 1]]), 'b', 2, 0);
    expect(next.size).toBe(0);
  });
});
