import { RefreshCw, Search, Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  MAX_LOOKUP_LENGTH,
  isSingleWord,
  normalizeLookupText,
  type LookupAnchor,
  type LookupErrorCode,
} from '@/lib/lookup';
import {
  lookupGlossFallbackCopy,
  lookupGlossHintCopy,
  lookupGlossSourceLabel,
} from '../copy';
import type { LookupCard as LookupCardNode } from '@/lib/lookup-stack';
import { cn } from '@/lib/utils';

type LookupCardProps = {
  card: LookupCardNode;
  depth?: number;
  onOpen: (id: string) => void;
  onRetry: (id: string) => void;
  onClose: (id: string) => void;
  onSubmitQuery: (id: string, text: string, anchor: LookupAnchor) => void;
};

const CARD_MARGIN = 8;
const CARD_WIDTH = 320;
const MIN_CARD_HEIGHT = 160;
const DEPTH_OFFSET = 12;

const ERROR_COPY: Record<LookupErrorCode, string> = {
  empty: 'Chọn một từ hoặc cụm ngắn.',
  'not-found': 'Không tìm thấy từ này.',
  network: 'Không kết nối được từ điển.',
  'rate-limit': 'Hết hạn mức tra từ. Thử lại sau.',
  failed: 'Không tra được. Thử lại.',
};

function positionFor(
  anchor: LookupAnchor,
  depth: number,
): {
  style: CSSProperties;
  maxHeight: number;
} {
  const width = Math.min(CARD_WIDTH, window.innerWidth - CARD_MARGIN * 2);
  const shift = depth * DEPTH_OFFSET;
  const left = Math.min(
    Math.max(CARD_MARGIN, anchor.left + shift),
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
      ? {
          left,
          top: anchor.bottom + CARD_MARGIN,
          width,
          zIndex: 50 + depth,
        }
      : {
          left,
          bottom: window.innerHeight - anchor.top + CARD_MARGIN,
          width,
          zIndex: 50 + depth,
        },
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

function QueryInput({
  card,
  onSubmit,
}: {
  card: LookupCardNode;
  onSubmit: (text: string) => void;
}) {
  const [draft, setDraft] = useState(card.text);

  useEffect(() => {
    setDraft(card.text);
  }, [card.text]);

  const submit = () => {
    const text = normalizeLookupText(draft);
    if (!text || text === card.text) {
      setDraft(card.text);
      return;
    }
    onSubmit(text);
  };

  return (
    <Input
      aria-label="Tra từ khác"
      autoComplete="off"
      className="h-7 min-w-0 flex-1 border-2 border-foreground px-1.5 text-sm font-black"
      maxLength={MAX_LOOKUP_LENGTH}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          submit();
          return;
        }
        // Keep typing from triggering the host page's keyboard shortcuts.
        if (event.key !== 'Escape') {
          event.stopPropagation();
        }
      }}
      spellCheck={false}
      value={draft}
    />
  );
}

function LookupBody({
  card,
  onRetry,
}: {
  card: LookupCardNode;
  onRetry: () => void;
}) {
  if (card.status === 'loading') {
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

  if (card.status === 'error') {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-bold">{ERROR_COPY[card.error]}</p>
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

  if (card.status !== 'ready') {
    return null;
  }

  const { result } = card;
  const fallbackCopy = lookupGlossFallbackCopy(result.glossHint);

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

      {result.translation && fallbackCopy ? (
        <p className="text-[11px] leading-snug font-bold text-muted-foreground">
          {fallbackCopy}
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
              <span className="font-bold" data-lookup-text="">
                {definition.definition}
              </span>
              {definition.example ? (
                <span
                  className="text-[11px] text-muted-foreground italic"
                  data-lookup-text=""
                >
                  “{definition.example}”
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {!result.translation && result.definitions.length > 0 ? (
        <p className="text-[11px] leading-snug font-bold text-muted-foreground">
          {lookupGlossHintCopy(result.glossHint)}
        </p>
      ) : null}

      {!result.translation &&
      result.definitions.length === 0 &&
      isSingleWord(result.text) ? (
        <p className="text-[11px] leading-snug font-bold text-muted-foreground">
          Không tìm thấy trong từ điển.{' '}
          {lookupGlossHintCopy(result.glossHint)}
        </p>
      ) : null}

      {!result.translation &&
      result.definitions.length === 0 &&
      !isSingleWord(result.text) ? (
        <p className="text-[11px] leading-snug font-bold text-muted-foreground">
          {lookupGlossHintCopy(result.glossHint)}
        </p>
      ) : null}

      <p className="text-[10px] font-bold text-muted-foreground">
        Tra từ · dictionaryapi.dev
        {lookupGlossSourceLabel(result.glossSource)
          ? ` · nghĩa VI: ${lookupGlossSourceLabel(result.glossSource)}`
          : ''}
        {' · '}phát âm trên máy
      </p>
    </div>
  );
}

/** Stack-aware lookup card. Fixed coordinates keep it near the selection;
 * `depth` offsets nested cards so the parent stays visible. */
export function LookupCard({
  card,
  depth = 0,
  onOpen,
  onRetry,
  onClose,
  onSubmitQuery,
}: LookupCardProps) {
  const { style, maxHeight } = positionFor(card.anchor, depth);

  if (card.status === 'preview') {
    return (
      <Button
        className="pointer-events-auto fixed z-50 max-w-[240px] justify-start truncate"
        data-lookup-card=""
        data-lookup-card-id={card.id}
        onClick={() => onOpen(card.id)}
        size="xs"
        style={style}
        type="button"
        variant="default"
      >
        <Search aria-hidden="true" />
        Tra “{card.text}”
      </Button>
    );
  }

  return (
    <Card
      aria-label={`Tra từ: ${card.text}`}
      className="pointer-events-auto fixed z-50 gap-2 border-2 border-foreground py-2 shadow-[4px_4px_0_0_var(--foreground)]"
      data-lookup-card=""
      data-lookup-card-id={card.id}
      role="dialog"
      size="sm"
      style={{ ...style, maxHeight }}
    >
      <div className="flex items-start justify-between gap-2 px-2.5">
        <QueryInput
          card={card}
          onSubmit={(text) => onSubmitQuery(card.id, text, card.anchor)}
        />
        {card.status === 'ready' ? <SpeakButton text={card.text} /> : null}
        <Button
          aria-label="Đóng tra từ"
          className="shrink-0"
          onClick={() => onClose(card.id)}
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
          card.status === 'loading' && 'pb-1',
        )}
      >
        <LookupBody card={card} onRetry={() => onRetry(card.id)} />
      </div>
    </Card>
  );
}
