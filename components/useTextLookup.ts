/**
 * Selection → lookup orchestration for the riff list (issue #28). The hook owns
 * listener wiring, request de-duplication and stale-result rejection; rendering
 * the card stays in `LookupCard`. Selection must start inside `[data-lookup-text]`
 * so timestamps and the Vietnamese translation never become the query.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  LookupError,
  isLookupTextValid,
  lookupText as lookupDirect,
  normalizeLookupText,
  type LookupAnchor,
  type LookupResult,
  type LookupState,
} from '@/lib/lookup';

type UseTextLookupOptions = {
  enabled: boolean;
  selection: boolean;
  doubleClick: boolean;
  autoOpen: boolean;
  /** Closes the card when it changes; panel passes the video id. */
  videoId: string | null;
  /** `panel` only accepts transcript text; `page` accepts any page selection. */
  scope?: 'panel' | 'page';
  /**
   * Page lookups inject a background relay because content-script fetches are
   * subject to the host page's CSP. The panel keeps the direct fetch.
   */
  lookup?: (text: string) => Promise<LookupResult>;
};

const TRIGGER_SCOPE = '[data-lookup-scope]';
const TRIGGER_TEXT = '[data-lookup-text]';
const LOOKUP_CARD = '[data-lookup-card]';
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

/** Scroll/pointer events can originate inside the card's own scroll area. */
function isInsideCard(event: Event): boolean {
  return event
    .composedPath()
    .some(
      (node) => node instanceof Element && node.closest(LOOKUP_CARD) !== null,
    );
}

export function useTextLookup({
  enabled,
  selection: selectionTrigger,
  doubleClick: doubleClickTrigger,
  autoOpen,
  videoId,
  scope = 'panel',
  lookup = lookupDirect,
}: UseTextLookupOptions): {
  state: LookupState;
  open: () => void;
  retry: () => void;
  close: () => void;
} {
  const [state, setState] = useState<LookupState>({ status: 'idle' });
  const sequenceRef = useRef(0);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);

  const run = useCallback((text: string, anchor: LookupAnchor, force = false) => {
    const sequence = ++sequenceRef.current;
    if (force || autoOpen) {
      setState({ status: 'loading', text, anchor });
    } else {
      setState({ status: 'preview', text, anchor });
      return;
    }

    void (async () => {
      try {
        const result = await lookup(text);
        if (sequenceRef.current === sequence) {
          setState({ status: 'ready', text, anchor, result });
        }
      } catch (error) {
        if (sequenceRef.current !== sequence) {
          return;
        }
        setState({
          status: 'error',
          text,
          anchor,
          error: error instanceof LookupError ? error.code : 'failed',
        });
      }
    })();
  }, [autoOpen, lookup]);

  const open = useCallback(() => {
    if (state.status === 'preview') {
      run(state.text, state.anchor, true);
    }
  }, [run, state]);

  const retry = useCallback(() => {
    if (state.status === 'error') {
      run(state.text, state.anchor, true);
    }
  }, [run, state]);

  const close = useCallback(() => {
    sequenceRef.current += 1;
    setState({ status: 'idle' });
  }, []);

  useEffect(() => {
    if (!enabled) {
      close();
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (isInsideCard(event)) {
        return;
      }
      pointerRef.current = { x: event.clientX, y: event.clientY };
      // Bump the sequence too, so an in-flight lookup cannot reopen the card.
      close();
    };

    const handleMouseUp = (event: MouseEvent) => {
      if (event.button !== 0 || isInsideCard(event)) {
        return;
      }

      const selection = window.getSelection();
      if (selection === null || selection.isCollapsed) {
        return;
      }
      const text = normalizeLookupText(selection.toString());
      if (!text || !isLookupTextValid(text)) {
        return;
      }

      const anchorElement = elementForNode(selection.anchorNode);
      if (anchorElement === null) {
        return;
      }
      if (scope === 'panel') {
        if (
          anchorElement.closest(TRIGGER_SCOPE) === null ||
          anchorElement.closest(TRIGGER_TEXT) === null
        ) {
          return;
        }
      } else if (
        anchorElement.closest(LOOKUP_CARD) !== null ||
        anchorElement.closest(NON_TEXT_INPUT) !== null
      ) {
        return;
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
      run(text, anchor);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
      }
    };

    const handleScroll = (event: Event) => {
      if (isInsideCard(event)) {
        return;
      }
      close();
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
  }, [close, doubleClickTrigger, enabled, run, scope, selectionTrigger]);

  useEffect(() => {
    close();
  }, [close, videoId]);

  return { state, open, retry, close };
}
