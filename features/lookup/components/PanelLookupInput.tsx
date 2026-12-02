import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  MAX_LOOKUP_LENGTH,
  normalizeLookupText,
  type LookupAnchor,
} from '@/lib/lookup';

/** Persistent panel input for looking up text that is not on the page. */
export function PanelLookupInput({
  onSubmit,
}: {
  onSubmit: (text: string, anchor: LookupAnchor) => void;
}) {
  const [text, setText] = useState('');

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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

  return (
    <form
      className="flex shrink-0 items-center gap-1.5 px-3 pt-2"
      onSubmit={submit}
    >
      <Input
        aria-label="Tra từ"
        autoComplete="off"
        className="h-8 border-2 border-foreground text-sm font-bold"
        maxLength={MAX_LOOKUP_LENGTH}
        onChange={(event) => setText(event.target.value)}
        placeholder="Tra từ hoặc cụm…"
        spellCheck={false}
        value={text}
      />
      <Button aria-label="Tra từ" size="icon-sm" type="submit" variant="outline">
        <Search aria-hidden="true" />
      </Button>
    </form>
  );
}
