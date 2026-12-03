/**
 * Selection + manual query orchestration for the lookup card (v1.7).
 *
 * The hook owns a capped chain of cards: a root query from the panel input or
 * a page selection, then nested queries selected inside a card. DOM listeners
 * classify the event source; `lib/lookup-stack.ts` owns the pure stack rules.
 */

import { useCallback, useEffect, useReducer, useRef } from 'react';

import {
  LookupError,
  isLookupTextValid,
  lookupText as lookupDirect,
  normalizeLookupText,
  type LookupAnchor,
  type LookupResult,
} from '@/lib/lookup';
import {
  activeLookupCard,
  findLookupCard,
  lookupStackReducer,
  type LookupCard,
} from '@/lib/lookup-stack';

type UseTextLookupOptions = {
  enabled: boolean;
  selection: boolean;
  doubleClick: boolean;
  autoOpen: boolean;
  /** Closes the stack when it changes; panel passes the video id. */
  videoId: string | null;
  /** `panel` only accepts transcript text for a root lookup; `page` accepts any page selection. */
  scope?: 'panel' | 'page';
  /**
   * The overlay's Shadow DOM root. Chrome's document selection collapses
   * inside a shadow root, so card selections must be read from the root.
   */
  shadowRoot?: ShadowRoot | null;
  /**
   * Restrict root lookups to this Shadow DOM root (the page subtitle strip).
   * Selections elsewhere in the document are ignored.
   */
  selectionRoot?: ShadowRoot | null;
  /**
   * Ignore gestures that start inside this selector. The page-wide overlay
   * uses it to stay out of the page subtitle's own lookup stack.
   */
  ignoreSelector?: string;
  /**
   * Page lookups inject a background relay because content-script fetches are
   * subject to the host page's CSP. The panel keeps the direct fetch.
   */
  lookup?: (text: string) => Promise<LookupResult>;
};

const TRIGGER_SCOPE = '[data-lookup-scope]';
const TRIGGER_TEXT = '[data-lookup-text]';
const LOOKUP_CARD_ID = '[data-lookup-card-id]';
const NON_TEXT_INPUT =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';
const DRAG_THRESHOLD_PX = 4;

function anchorFromRange(range: Range): LookupAnchor {
  const rects = range.getClientRects();
  const rect = rects[rects.length - 1] ?? range.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
  };
}

function elementForNode(node: Node | null): Element | null {
  if (node === null) {
    return null;
  }
  return node instanceof Element ? node : node.parentElement;
}

type ShadowSelectionRoot = ShadowRoot & {
  getSelection?: () => Selection | null;
};

/**
 * Chrome's `window.getSelection()` collapses (or loses its range) when the
 * selection lives in a Shadow DOM. `ShadowRoot.getSelection()` is Chromium's
 * escape hatch and returns the real text node + client rects.
 */
function readShadowSelection(
  root: ShadowRoot | null | undefined,
): Selection | null {
  if (!root) {
    return null;
  }
  const getSelection = (root as ShadowSelectionRoot).getSelection;
  if (typeof getSelection !== 'function') {
    return null;
  }
  try {
    const selection = getSelection.call(root);
    return selection !== null && !selection.isCollapsed ? selection : null;
  } catch {
    return null;
  }
}

/** Deepest card id in the event's composed path, across shadow boundaries. */
function cardIdForEvent(event: Event): string | null {
  for (const node of event.composedPath()) {
    if (!(node instanceof Element)) {
      continue;
    }
    const card = node.closest(LOOKUP_CARD_ID);
    if (card instanceof Element) {
      return card.getAttribute('data-lookup-card-id');
    }
  }
  return null;
}

function cardIdFor(element: Element | null): string | null {
  const card = element?.closest(LOOKUP_CARD_ID);
  return card instanceof Element ? card.getAttribute('data-lookup-card-id') : null;
}

export function useTextLookup({
  enabled,
  selection: selectionTrigger,
  doubleClick: doubleClickTrigger,
  autoOpen,
  videoId,
  scope = 'panel',
  shadowRoot = null,
  selectionRoot = null,
  ignoreSelector,
  lookup = lookupDirect,
}: UseTextLookupOptions): {
  cards: LookupCard[];
  activeCard: LookupCard | null;
  submitRoot: (text: string, anchor: LookupAnchor, force?: boolean) => void;
  submitChild: (parentId: string, text: string, anchor: LookupAnchor) => void;
  replaceQuery: (id: string, text: string, anchor: LookupAnchor) => void;
  open: (id: string) => void;
  retry: (id: string) => void;
  back: () => void;
  close: (id: string) => void;
  closeAll: () => void;
} {
  const [cards, dispatch] = useReducer(lookupStackReducer, []);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;

  const lookupRef = useRef(lookup);
  lookupRef.current = lookup;

  const sequenceRef = useRef(0);
  const idRef = useRef(0);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const pointerCardRef = useRef<string | null>(null);
  const shadowRootRef = useRef(shadowRoot);
  shadowRootRef.current = shadowRoot;
  const selectionRootRef = useRef(selectionRoot);
  selectionRootRef.current = selectionRoot;

  const fetchCard = useCallback(
    (id: string, text: string, generation: number) => {
      void (async () => {
        try {
          const result = await lookupRef.current(text);
          dispatch({ type: 'ready', id, generation, result });
        } catch (error) {
          dispatch({
            type: 'error',
            id,
            generation,
            error: error instanceof LookupError ? error.code : 'failed',
          });
        }
      })();
    },
    [],
  );

  const makeCard = useCallback(
    (
      parentId: string | null,
      text: string,
      anchor: LookupAnchor,
      openNow: boolean,
    ): LookupCard => {
      const generation = ++sequenceRef.current;
      return {
        id: `lookup-${++idRef.current}`,
        parentId,
        text,
        anchor,
        generation,
        status: openNow ? 'loading' : 'preview',
      };
    },
    [],
  );

  const normalize = useCallback((raw: string): string | null => {
    const text = normalizeLookupText(raw);
    if (!text || !isLookupTextValid(text)) {
      return null;
    }
    return text;
  }, []);

  const submitRoot = useCallback(
    (raw: string, anchor: LookupAnchor, force = true) => {
      const text = normalize(raw);
      if (text === null) {
        return;
      }
      const openNow = force || autoOpen;
      const card = makeCard(null, text, anchor, openNow);
      dispatch({ type: 'root', card });
      if (openNow) {
        fetchCard(card.id, text, card.generation);
      }
    },
    [autoOpen, fetchCard, makeCard, normalize],
  );

  const submitChild = useCallback(
    (parentId: string, raw: string, anchor: LookupAnchor) => {
      const text = normalize(raw);
      if (text === null) {
        return;
      }
      const parent = findLookupCard(cardsRef.current, parentId);
      if (parent === null || parent.text === text) {
        return;
      }
      const card = makeCard(parentId, text, anchor, autoOpen);
      dispatch({ type: 'push', parentId, card });
      if (card.status === 'loading') {
        fetchCard(card.id, text, card.generation);
      }
    },
    [autoOpen, fetchCard, makeCard, normalize],
  );

  const replaceQuery = useCallback(
    (id: string, raw: string, anchor: LookupAnchor) => {
      const text = normalize(raw);
      if (text === null) {
        return;
      }
      const current = findLookupCard(cardsRef.current, id);
      if (current === null || current.text === text) {
        return;
      }
      const generation = ++sequenceRef.current;
      dispatch({ type: 'replace', id, text, anchor, generation });
      fetchCard(id, text, generation);
    },
    [fetchCard, normalize],
  );

  const open = useCallback(
    (id: string) => {
      const current = findLookupCard(cardsRef.current, id);
      if (current === null || current.status !== 'preview') {
        return;
      }
      const generation = ++sequenceRef.current;
      dispatch({ type: 'start', id, generation });
      fetchCard(id, current.text, generation);
    },
    [fetchCard],
  );

  const retry = useCallback(
    (id: string) => {
      const current = findLookupCard(cardsRef.current, id);
      if (current === null || current.status !== 'error') {
        return;
      }
      const generation = ++sequenceRef.current;
      dispatch({ type: 'start', id, generation });
      fetchCard(id, current.text, generation);
    },
    [fetchCard],
  );

  const back = useCallback(() => {
    dispatch({ type: 'back' });
  }, []);

  const close = useCallback((id: string) => {
    dispatch({ type: 'close', id });
  }, []);

  const closeAll = useCallback(() => {
    dispatch({ type: 'closeAll' });
  }, []);

  useEffect(() => {
    if (!enabled) {
      closeAll();
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const cardId = cardIdForEvent(event);
      pointerRef.current = { x: event.clientX, y: event.clientY };
      pointerCardRef.current = cardId;
      if (cardId !== null) {
        return;
      }
      // Bump the stack too, so an in-flight lookup cannot reopen a card.
      closeAll();
    };

    const handleMouseUp = (event: MouseEvent) => {
      if (event.button !== 0) {
        return;
      }
      if (
        ignoreSelector !== undefined &&
        event
          .composedPath()
          .some(
            (node) =>
              node instanceof Element && node.matches(ignoreSelector),
          )
      ) {
        // The page subtitle runs its own lookup stack; the page-wide overlay
        // must not open a duplicate card for the same gesture.
        return;
      }

      const pressedCardId = pointerCardRef.current;
      const releasedCardId = cardIdForEvent(event);
      if (pressedCardId !== releasedCardId) {
        // A gesture that starts or ends outside its card is ambiguous.
        return;
      }

      const lookupSelectionRoot = selectionRootRef.current;
      const inSelectionRoot =
        lookupSelectionRoot !== null &&
        event.composedPath().includes(lookupSelectionRoot.host);
      if (
        lookupSelectionRoot !== null &&
        releasedCardId === null &&
        !inSelectionRoot
      ) {
        // A document selection outside the strip is not this overlay's input.
        return;
      }

      // Selections inside the overlay's shadow root are collapsed in the
      // document selection; read them from the root instead. The page subtitle
      // always reads its own root; the page overlay reads it for card gestures.
      const shadowSelection = readShadowSelection(
        lookupSelectionRoot ??
          (releasedCardId !== null ? shadowRootRef.current : null),
      );
      const selection =
        lookupSelectionRoot !== null
          ? shadowSelection
          : (shadowSelection ?? window.getSelection());
      if (selection === null || selection.isCollapsed) {
        return;
      }
      const text = normalizeLookupText(selection.toString());
      if (!text || !isLookupTextValid(text)) {
        return;
      }

      const anchorElement = elementForNode(selection.anchorNode);
      const focusElement = elementForNode(selection.focusNode);
      if (anchorElement === null) {
        return;
      }

      const anchorCardId = cardIdFor(anchorElement);
      const focusCardId = cardIdFor(focusElement);
      const sourceCardId = releasedCardId ?? anchorCardId;

      if (
        releasedCardId !== null &&
        shadowSelection === null &&
        (anchorCardId !== releasedCardId || focusCardId !== releasedCardId)
      ) {
        // The document selection still points somewhere else; it is not this
        // card gesture's selection.
        return;
      }

      if (sourceCardId !== null) {
        if (
          (focusCardId !== null && focusCardId !== sourceCardId) ||
          (anchorCardId !== null && anchorCardId !== sourceCardId)
        ) {
          // A selection that crosses a card boundary would be ambiguous.
          return;
        }
        if (anchorElement.closest(NON_TEXT_INPUT) !== null) {
          return;
        }
        // Only definitions/examples are lookup sources, not the Vietnamese
        // gloss, labels or card buttons.
        if (
          anchorElement.closest(TRIGGER_TEXT) === null ||
          focusElement === null ||
          focusElement.closest(TRIGGER_TEXT) === null
        ) {
          return;
        }
      } else {
        if (focusCardId !== null) {
          return;
        }
        if (
          anchorElement.closest(NON_TEXT_INPUT) !== null ||
          focusElement?.closest(NON_TEXT_INPUT) !== null
        ) {
          return;
        }
        if (lookupSelectionRoot !== null) {
          // The strip only exposes the English sentence; selecting the VI line
          // or the card chrome must not start a dictionary lookup.
          if (
            anchorElement.closest(TRIGGER_TEXT) === null ||
            focusElement === null ||
            focusElement.closest(TRIGGER_TEXT) === null
          ) {
            return;
          }
        }
        if (scope === 'panel') {
          if (
            anchorElement.closest(TRIGGER_SCOPE) === null ||
            anchorElement.closest(TRIGGER_TEXT) === null
          ) {
            return;
          }
        }
      }

      const pointerStart = pointerRef.current;
      const dragged =
        pointerStart !== null &&
        Math.hypot(
          event.clientX - pointerStart.x,
          event.clientY - pointerStart.y,
        ) >= DRAG_THRESHOLD_PX;
      const doubleClicked = event.detail >= 2;

      const triggerMatches =
        (dragged && selectionTrigger) ||
        (doubleClicked && doubleClickTrigger);
      if (!triggerMatches) {
        return;
      }

      const anchor = anchorFromRange(selection.getRangeAt(0));
      if (anchor.right - anchor.left <= 0 && anchor.bottom - anchor.top <= 0) {
        return;
      }

      if (sourceCardId !== null) {
        submitChild(sourceCardId, text, anchor);
      } else {
        submitRoot(text, anchor, false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        back();
      }
    };

    const handleScroll = (event: Event) => {
      if (cardIdForEvent(event) !== null) {
        return;
      }
      closeAll();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [
    back,
    closeAll,
    doubleClickTrigger,
    enabled,
    ignoreSelector,
    scope,
    selectionTrigger,
    submitChild,
    submitRoot,
  ]);

  useEffect(() => {
    closeAll();
  }, [closeAll, videoId]);

  return {
    cards,
    activeCard: activeLookupCard(cards),
    submitRoot,
    submitChild,
    replaceQuery,
    open,
    retry,
    back,
    close,
    closeAll,
  };
}
