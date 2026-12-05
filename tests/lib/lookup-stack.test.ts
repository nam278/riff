import { describe, expect, it } from 'vitest';

import type { LookupAnchor, LookupResult } from '@/lib/lookup';
import {
  MAX_LOOKUP_STACK,
  activeLookupCard,
  lookupStackReducer,
  type LookupCard,
} from '@/lib/lookup-stack';

const ANCHOR: LookupAnchor = { left: 10, top: 20, right: 80, bottom: 36 };

const RESULT: LookupResult = {
  text: 'hello',
  translation: 'xin chào',
  phonetic: '/həˈləʊ/',
  definitions: [],
  glossSource: 'none',
  glossHint: null,
  aiFallback: false,
};

function card(
  id: string,
  overrides: Partial<LookupCard> = {},
): LookupCard {
  return {
    id,
    parentId: null,
    text: id,
    anchor: ANCHOR,
    generation: 1,
    status: 'preview',
    ...overrides,
  } as LookupCard;
}

describe('lookup stack reducer', () => {
  it('replaces the stack with a root card', () => {
    const cards = [card('a'), card('b', { parentId: 'a' })];
    const next = lookupStackReducer(cards, {
      type: 'root',
      card: card('root', { parentId: 'old' }),
    });

    expect(next).toEqual([card('root', { parentId: null })]);
    expect(activeLookupCard(next)?.id).toBe('root');
  });

  it('appends a child to the selected parent', () => {
    const cards = [card('a')];
    const next = lookupStackReducer(cards, {
      type: 'push',
      parentId: 'a',
      card: card('b', { parentId: 'a', status: 'loading' }),
    });

    expect(next.map((item) => item.id)).toEqual(['a', 'b']);
    expect(next[1]?.parentId).toBe('a');
  });

  it('truncates existing descendants when pushing from an earlier card', () => {
    const cards = [
      card('a'),
      card('b', { parentId: 'a' }),
      card('c', { parentId: 'b' }),
    ];
    const next = lookupStackReducer(cards, {
      type: 'push',
      parentId: 'b',
      card: card('new', { parentId: 'b' }),
    });

    expect(next.map((item) => item.id)).toEqual(['a', 'b', 'new']);
    expect(next[2]?.parentId).toBe('b');
  });

  it('replaces the top card when the stack is full', () => {
    const cards = [
      card('a'),
      card('b', { parentId: 'a' }),
      card('c', { parentId: 'b' }),
    ];
    const next = lookupStackReducer(cards, {
      type: 'push',
      parentId: 'c',
      card: card('new', { parentId: 'c' }),
    });

    expect(next.map((item) => item.id)).toEqual(['a', 'b', 'new']);
    expect(next).toHaveLength(MAX_LOOKUP_STACK);
    expect(next[2]?.parentId).toBe('b');
  });

  it('ignores a push whose parent is gone', () => {
    const cards = [card('a')];
    const next = lookupStackReducer(cards, {
      type: 'push',
      parentId: 'missing',
      card: card('b', { parentId: 'missing' }),
    });

    expect(next).toBe(cards);
  });

  it('replaces a query and truncates its children', () => {
    const cards = [
      card('a'),
      card('b', { parentId: 'a', status: 'ready', result: RESULT }),
      card('c', { parentId: 'b' }),
    ];
    const next = lookupStackReducer(cards, {
      type: 'replace',
      id: 'b',
      text: 'world',
      anchor: ANCHOR,
      generation: 9,
    });

    expect(next.map((item) => item.id)).toEqual(['a', 'b']);
    expect(next[1]).toMatchObject({
      parentId: 'a',
      text: 'world',
      generation: 9,
      status: 'loading',
    });
  });

  it('starts a preview card and settles the matching generation', () => {
    const started = lookupStackReducer([card('a')], {
      type: 'start',
      id: 'a',
      generation: 4,
    });
    expect(started[0]).toMatchObject({ status: 'loading', generation: 4 });

    const ready = lookupStackReducer(started, {
      type: 'ready',
      id: 'a',
      generation: 4,
      result: RESULT,
    });
    expect(ready[0]).toMatchObject({ status: 'ready', result: RESULT });
  });

  it('ignores a stale or missing result', () => {
    const cards = [card('a', { generation: 4, status: 'loading' })];

    expect(
      lookupStackReducer(cards, {
        type: 'ready',
        id: 'a',
        generation: 3,
        result: RESULT,
      }),
    ).toBe(cards);
    expect(
      lookupStackReducer(cards, {
        type: 'ready',
        id: 'missing',
        generation: 4,
        result: RESULT,
      }),
    ).toBe(cards);
    expect(
      lookupStackReducer(cards, {
        type: 'error',
        id: 'a',
        generation: 3,
        error: 'network',
      }),
    ).toBe(cards);
  });

  it('settles an error for the current generation', () => {
    const cards = [card('a', { generation: 4, status: 'loading' })];
    const next = lookupStackReducer(cards, {
      type: 'error',
      id: 'a',
      generation: 4,
      error: 'network',
    });

    expect(next[0]).toMatchObject({ status: 'error', error: 'network' });
  });

  it('goes back one card', () => {
    const cards = [card('a'), card('b', { parentId: 'a' })];
    const next = lookupStackReducer(cards, { type: 'back' });

    expect(next.map((item) => item.id)).toEqual(['a']);
  });

  it('closes a card and its descendants', () => {
    const cards = [
      card('a'),
      card('b', { parentId: 'a' }),
      card('c', { parentId: 'b' }),
    ];

    expect(
      lookupStackReducer(cards, { type: 'close', id: 'b' }).map(
        (item) => item.id,
      ),
    ).toEqual(['a']);
    expect(lookupStackReducer(cards, { type: 'close', id: 'a' })).toEqual([]);
  });

  it('clears the whole stack', () => {
    const cards = [card('a'), card('b', { parentId: 'a' })];
    expect(lookupStackReducer(cards, { type: 'closeAll' })).toEqual([]);
  });
});
