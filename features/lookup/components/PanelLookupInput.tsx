import { Search, Sparkles } from 'lucide-react';
import {
  useState,
  type ClipboardEvent,
  type FormEvent,
} from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  BTW_QUESTION_MAX_LENGTH,
  parseBtwCommand,
} from '@/features/ai/btw';
import {
  MAX_LOOKUP_LENGTH,
  normalizeLookupText,
  type LookupAnchor,
} from '@/lib/lookup';

type PanelLookupInputProps = {
  /** Normal lookup is only submitted while lookup itself is enabled. */
  lookupEnabled: boolean;
  /** `/btw` is only recognised while the AI option is enabled. */
  btwEnabled: boolean;
  onSubmit: (text: string, anchor: LookupAnchor) => void;
  onBtw: (question: string) => void;
};

/** Persistent panel input for lookups and `/btw` AI questions. */
export function PanelLookupInput({
  lookupEnabled,
  btwEnabled,
  onSubmit,
  onBtw,
}: PanelLookupInputProps) {
  const [text, setText] = useState('');
  const btw = btwEnabled ? parseBtwCommand(text) : null;
  const isBtw = btw !== null;
  const actionLabel = isBtw ? 'Hỏi AI' : 'Tra từ';
  // `/btw` questions are allowed to be much longer than a dictionary query.
  // Raise the cap as soon as the command is typed, and intercept a pasted
  // `/btw …` so the browser cannot truncate it at the lookup limit first.
  const inputMaxLength = isBtw
    ? BTW_QUESTION_MAX_LENGTH + '/btw '.length
    : MAX_LOOKUP_LENGTH;

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    if (!btwEnabled) {
      return;
    }
    const pasted = event.clipboardData.getData('text').trimStart();
    if (!/^\/btw(\s|$)/i.test(pasted)) {
      return;
    }
    event.preventDefault();
    setText(pasted.slice(0, BTW_QUESTION_MAX_LENGTH + '/btw '.length));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (btw !== null) {
      onBtw(btw.question);
      setText('');
      return;
    }
    if (!lookupEnabled) {
      return;
    }
    const value = normalizeLookupText(text);
    if (!value) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    onSubmit(value, {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
    });
  };

  const placeholder = lookupEnabled
    ? btwEnabled
      ? 'Tra từ… hoặc /btw để hỏi AI'
      : 'Tra từ hoặc cụm…'
    : 'Gõ /btw để hỏi AI…';

  return (
    <form
      className="flex shrink-0 items-center gap-1.5 px-3 pt-2"
      onSubmit={submit}
    >
      <Input
        aria-label={
          !lookupEnabled
            ? 'Hỏi AI bằng /btw'
            : btwEnabled
              ? 'Tra từ hoặc /btw'
              : 'Tra từ'
        }
        autoComplete="off"
        className="h-8 border-2 border-foreground text-sm font-bold"
        maxLength={inputMaxLength}
        onChange={(event) => setText(event.target.value)}
        onPaste={handlePaste}
        placeholder={placeholder}
        spellCheck={false}
        value={text}
      />
      <Button
        aria-label={actionLabel}
        disabled={!isBtw && !lookupEnabled}
        size="icon-sm"
        type="submit"
        variant="outline"
      >
        {isBtw ? (
          <Sparkles aria-hidden="true" />
        ) : (
          <Search aria-hidden="true" />
        )}
      </Button>
    </form>
  );
}
