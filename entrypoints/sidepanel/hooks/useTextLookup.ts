/**
 * Selection → lookup orchestration for the riff list (issue #28). The hook owns
 * listener wiring, request de-duplication and stale-result rejection; rendering
 * the card stays in `LookupCard`. Selection must start inside `[data-lookup-text]`
 * so timestamps and the Vietnamese translation never become the query.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  LookupError,
  lookupText,
  normalizeLookupText,
  type LookupErrorCode,
  type LookupResult,
} from '@/lib/lookup';

export type LookupAnchor = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type LookupState =
  | { status: 'idle' }
  | { status: 'preview'; text: string; anchor: LookupAnchor }
  | { status: 'loading'; text: string; anchor: LookupAnchor }
  | { status: 'ready'; text: string; anchor: LookupAnchor; result: LookupResult }
  | {
      status: 'error';
      text: string;
      anchor: LookupAnchor;
      error: LookupErrorCode;
    };

type UseTextLookupOptions = {
  enabled: boolean;
  selection: boolean;
  doubleClick: boolean;
  autoOpen: boolean;
  videoId: string | null;
};

const TRIGGER_SCOPE = '[data-lookup-scope]';
const TRIGGER_TEXT = '[data-lookup-text]';
const LOOKUP_CARD = '[data-lookup-card]';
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

export function useTextLookup({
  enabled,
  selection: selectionTrigger,
  doubleClick: doubleClickTrigger,
  autoOpen,
  videoId,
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
        const result = await lookupText(text);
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
  }, [autoOpen]);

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
      const target = event.target as Element | null;
      if (target?.closest(LOOKUP_CARD)) {
        return;
      }
      pointerRef.current = { x: event.clientX, y: event.clientY };
      setState((previous) =>
        previous.status === 'idle' ? previous : { status: 'idle' },
      );
    };

    const handleMouseUp = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target?.closest(LOOKUP_CARD)) {
        return;
      }

      const selection = window.getSelection();
      if (selection === null || selection.isCollapsed) {
        return;
      }
      const text = normalizeLookupText(selection.toString());
      if (!text) {
        return;
      }

      const anchorElement = elementForNode(selection.anchorNode);
      if (
        anchorElement === null ||
        anchorElement.closest(TRIGGER_SCOPE) === null ||
        anchorElement.closest(TRIGGER_TEXT) === null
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

    const handleScroll = () => close();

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
  }, [close, doubleClickTrigger, enabled, run, selectionTrigger]);

  useEffect(() => {
    if (videoId === null) {
      return;
    }
    close();
  }, [close, videoId]);

  return { state, open, retry, close };
}
