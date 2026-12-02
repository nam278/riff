import { RefreshCw, Search, Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type {
  LookupAnchor,
  LookupErrorCode,
  LookupState,
} from '@/lib/lookup';
import { cn } from '@/lib/utils';

type LookupCardProps = {
  state: LookupState;
  onOpen: () => void;
  onRetry: () => void;
  onClose: () => void;
};

const CARD_MARGIN = 8;
const CARD_WIDTH = 320;
const MIN_CARD_HEIGHT = 160;

const ERROR_COPY: Record<LookupErrorCode, string> = {
  empty: 'Chọn một từ hoặc cụm ngắn.',
  'not-found': 'Không tìm thấy từ này.',
  network: 'Không kết nối được từ điển.',
  'rate-limit': 'Hết hạn mức tra từ. Thử lại sau.',
  failed: 'Không tra được. Thử lại.',
};

function positionFor(anchor: LookupAnchor): {
  style: CSSProperties;
  maxHeight: number;
} {
  const width = Math.min(CARD_WIDTH, window.innerWidth - CARD_MARGIN * 2);
  const left = Math.min(
    Math.max(CARD_MARGIN, anchor.left),
    Math.max(CARD_MARGIN, window.innerWidth - width - CARD_MARGIN),
  );
  const spaceBelow = window.innerHeight - anchor.bottom - CARD_MARGIN;
  const spaceAbove = anchor.top - CARD_MARGIN;
  const below = spaceBelow >= 200 || spaceBelow >= spaceAbove;
  const maxHeight = Math.max(
    MIN_CARD_HEIGHT,
    Math.min(340, below ? spaceBelow : spaceAbove),
  );

  return {
    maxHeight,
    style: below
      ? { left, top: anchor.bottom + CARD_MARGIN, width }
      : { left, bottom: window.innerHeight - anchor.top + CARD_MARGIN, width },
  };
}

/** On-device pronunciation. Dictionary CDN audio URLs are dead (404), so the
 * card speaks the word with the browser's speech synthesis instead. */
function SpeakButton({ text }: { text: string }) {
  const [failed, setFailed] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(
    () => () => {
      utteranceRef.current = null;
      window.speechSynthesis?.cancel();
    },
    [],
  );

  const speak = () => {
    const synth = window.speechSynthesis;
    if (
      synth === undefined ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      setFailed(true);
      return;
    }

    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.9;
    utterance.onstart = () => setFailed(false);
    utterance.onerror = (event) => {
      // A new click cancels the previous utterance; that is not a failure.
      if (event.error !== 'canceled' && event.error !== 'interrupted') {
        setFailed(true);
      }
    };
    utteranceRef.current = utterance;
    setFailed(false);
    try {
      synth.speak(utterance);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="flex shrink-0 flex-col items-end gap-0.5">
      <Button
        aria-label={`Nghe phát âm ${text}`}
        onClick={speak}
        size="icon-xs"
        title="Nghe phát âm"
        type="button"
        variant="ghost"
      >
        <Volume2 aria-hidden="true" />
      </Button>
      {failed ? (
        <span className="max-w-24 text-right text-[9px] leading-tight font-bold text-muted-foreground">
          Máy không phát được âm thanh
        </span>
      ) : null}
    </div>
  );
}

function LookupBody({ state, onRetry }: Pick<LookupCardProps, 'state' | 'onRetry'>) {
  if (state.status === 'loading') {
    return (
      <div aria-busy="true" className="flex flex-col gap-1.5">
        <p className="text-[11px] font-black tracking-[0.12em] text-muted-foreground uppercase">
          Đang tra…
        </p>
        <Skeleton className="h-5 w-3/4 rounded-sm" />
        <Skeleton className="h-3 w-full rounded-sm" />
        <Skeleton className="h-3 w-5/6 rounded-sm" />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-bold">{ERROR_COPY[state.error]}</p>
        <Button
          className="self-start"
          onClick={onRetry}
          size="xs"
          type="button"
          variant="outline"
        >
          <RefreshCw aria-hidden="true" />
          Thử lại
        </Button>
      </div>
    );
  }

  if (state.status !== 'ready') {
    return null;
  }

  const { result } = state;

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {result.translation ? (
        <p
          className="border-2 border-foreground bg-accent px-2 py-1 text-sm leading-snug font-black"
          lang="vi"
        >
          {result.translation}
        </p>
      ) : null}

      {result.phonetic ? (
        <span className="font-mono text-xs font-bold text-muted-foreground">
          {result.phonetic}
        </span>
      ) : null}

      {result.definitions.length > 0 ? (
        <ul className="flex min-h-0 flex-col gap-1.5 overflow-y-auto pr-1">
          {result.definitions.map((definition, index) => (
            <li
              className="flex flex-col gap-0.5 text-xs leading-snug"
              key={`${definition.partOfSpeech}-${index}`}
            >
              <span className="text-[10px] font-black tracking-[0.1em] text-muted-foreground uppercase">
                {definition.partOfSpeech}
              </span>
              <span className="font-bold">{definition.definition}</span>
              {definition.example ? (
                <span className="text-[11px] text-muted-foreground italic">
                  “{definition.example}”
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {!result.translation && result.definitions.length === 0 ? (
        <p className="text-xs font-bold text-muted-foreground">
          Không có nghĩa tiếng Việt cho lựa chọn này.
        </p>
      ) : null}

      <p className="text-[10px] font-bold text-muted-foreground">
        Tra từ online · dictionaryapi.dev + MyMemory · phát âm trên máy
      </p>
    </div>
  );
}

/** Selection-anchored lookup card. Rendered with fixed coordinates so it
 * follows the text instead of taking over the transcript column. */
export function LookupCard({ state, onOpen, onRetry, onClose }: LookupCardProps) {
  if (state.status === 'idle') {
    return null;
  }

  const { style, maxHeight } = positionFor(state.anchor);

  if (state.status === 'preview') {
    return (
      <Button
        className="pointer-events-auto fixed z-50 max-w-[240px] justify-start truncate"
        data-lookup-card=""
        onClick={onOpen}
        size="xs"
        style={style}
        type="button"
        variant="default"
      >
        <Search aria-hidden="true" />
        Tra “{state.text}”
      </Button>
    );
  }

  return (
    <Card
      aria-label={`Tra từ: ${state.text}`}
      className="pointer-events-auto fixed z-50 gap-2 border-2 border-foreground py-2 shadow-[4px_4px_0_0_var(--foreground)]"
      data-lookup-card=""
      role="dialog"
      size="sm"
      style={{ ...style, maxHeight }}
    >
      <div className="flex items-start justify-between gap-2 px-2.5">
        <p className="min-w-0 flex-1 text-sm leading-snug font-black break-words">
          {state.text}
        </p>
        {state.status === 'ready' ? <SpeakButton text={state.text} /> : null}
        <Button
          aria-label="Đóng tra từ"
          className="shrink-0"
          onClick={onClose}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div
        className={cn(
          'min-h-0 overflow-y-auto px-2.5',
          state.status === 'loading' && 'pb-1',
        )}
      >
        <LookupBody onRetry={onRetry} state={state} />
      </div>
    </Card>
  );
}
