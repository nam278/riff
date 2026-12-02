/**
 * Pure lookup stack used by the side panel and the page overlay (v1.7).
 *
 * One chain of cards: a root lookup plus nested lookups anchored inside the
 * previous card. The stack is capped so a page cannot be buried in dialogs;
 * when the cap is reached a nested lookup replaces the top card instead of
 * pushing a fourth. Rendering and DOM event wiring stay in
 * `features/lookup/hooks/useTextLookup.ts`.
 */

import type { LookupAnchor, LookupErrorCode, LookupResult } from './lookup';

export const MAX_LOOKUP_STACK = 3;

type LookupCardBase = {
  id: string;
  parentId: string | null;
  text: string;
  anchor: LookupAnchor;
  /** Request generation; async results only settle the matching one. */
  generation: number;
};

export type LookupCard =
  | (LookupCardBase & { status: 'preview' })
  | (LookupCardBase & { status: 'loading' })
  | (LookupCardBase & { status: 'ready'; result: LookupResult })
  | (LookupCardBase & { status: 'error'; error: LookupErrorCode });

export type LookupStackAction =
  | { type: 'root'; card: LookupCard }
  | { type: 'push'; parentId: string; card: LookupCard }
  | {
      type: 'replace';
      id: string;
      text: string;
      anchor: LookupAnchor;
      generation: number;
    }
  | { type: 'start'; id: string; generation: number }
  | {
      type: 'ready';
      id: string;
      generation: number;
      result: LookupResult;
    }
  | {
      type: 'error';
      id: string;
      generation: number;
      error: LookupErrorCode;
    }
  | { type: 'back' }
  | { type: 'close'; id: string }
  | { type: 'closeAll' };

function replaceAt(
  cards: LookupCard[],
  index: number,
  card: LookupCard,
): LookupCard[] {
  return [...cards.slice(0, index), card, ...cards.slice(index + 1)];
}

function canSettle(card: LookupCard, generation: number): boolean {
  return card.generation === generation;
}

export function lookupStackReducer(
  cards: LookupCard[],
  action: LookupStackAction,
): LookupCard[] {
  switch (action.type) {
    case 'root':
      return [{ ...action.card, parentId: null }];

    case 'push': {
      const parentIndex = cards.findIndex(
        (card) => card.id === action.parentId,
      );
      if (parentIndex === -1) {
        return cards;
      }

      // Selecting inside an older card discards the branch below it.
      const chain = cards.slice(0, parentIndex + 1);
      if (chain.length < MAX_LOOKUP_STACK) {
        return [
          ...chain,
          { ...action.card, parentId: action.parentId },
        ];
      }

      // At the cap, the new query replaces the top card as a sibling, so the
      // visible chain never grows past three.
      const parent = chain[chain.length - 2] ?? null;
      return [
        ...chain.slice(0, -1),
        { ...action.card, parentId: parent?.id ?? null },
      ];
    }

    case 'replace': {
      const index = cards.findIndex((card) => card.id === action.id);
      if (index === -1) {
        return cards;
      }
      const current = cards[index];
      if (current === undefined) {
        return cards;
      }
      return [
        ...cards.slice(0, index),
        {
          id: current.id,
          parentId: current.parentId,
          text: action.text,
          anchor: action.anchor,
          generation: action.generation,
          status: 'loading',
        },
      ];
    }

    case 'start': {
      const index = cards.findIndex((card) => card.id === action.id);
      if (index === -1) {
        return cards;
      }
      const current = cards[index];
      if (current === undefined) {
        return cards;
      }
      return replaceAt(cards, index, {
        id: current.id,
        parentId: current.parentId,
        text: current.text,
        anchor: current.anchor,
        generation: action.generation,
        status: 'loading',
      });
    }

    case 'ready': {
      const index = cards.findIndex((card) => card.id === action.id);
      if (index === -1) {
        return cards;
      }
      const current = cards[index];
      if (current === undefined || !canSettle(current, action.generation)) {
        return cards;
      }
      return replaceAt(cards, index, {
        id: current.id,
        parentId: current.parentId,
        text: current.text,
        anchor: current.anchor,
        generation: current.generation,
        status: 'ready',
        result: action.result,
      });
    }

    case 'error': {
      const index = cards.findIndex((card) => card.id === action.id);
      if (index === -1) {
        return cards;
      }
      const current = cards[index];
      if (current === undefined || !canSettle(current, action.generation)) {
        return cards;
      }
      return replaceAt(cards, index, {
        id: current.id,
        parentId: current.parentId,
        text: current.text,
        anchor: current.anchor,
        generation: current.generation,
        status: 'error',
        error: action.error,
      });
    }

    case 'back':
      return cards.slice(0, -1);

    case 'close': {
      const index = cards.findIndex((card) => card.id === action.id);
      return index === -1 ? cards : cards.slice(0, index);
    }

    case 'closeAll':
      return [];
  }
}

export function activeLookupCard(
  cards: readonly LookupCard[],
): LookupCard | null {
  return cards[cards.length - 1] ?? null;
}

export function findLookupCard(
  cards: readonly LookupCard[],
  id: string,
): LookupCard | null {
  return cards.find((card) => card.id === id) ?? null;
}
