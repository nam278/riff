import { useEffect, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import {
  BTW_SYSTEM_PROMPT,
  BTW_SYSTEM_PROMPT_MAX_LENGTH,
} from '../btw';

type BtwPromptFieldProps = {
  /** Custom prompt from Settings; empty means the built-in default. */
  value: string;
  onChange: (value: string) => void;
  onReset: () => void;
};

/** Settings → AI: editable system prompt for `/btw` (v1.9). */
export function BtwPromptField({
  value,
  onChange,
  onReset,
}: BtwPromptFieldProps) {
  const custom = value.trim().length > 0;
  const saved = custom ? value : BTW_SYSTEM_PROMPT;
  const [draft, setDraft] = useState(saved);

  // Re-sync after a save/reset, or if another surface changes the setting.
  useEffect(() => {
    setDraft(saved);
  }, [saved]);

  const trimmed = draft.trim();
  const dirty = trimmed !== saved.trim();

  const save = () => {
    if (!dirty) {
      return;
    }
    const next = trimmed.length === 0 ? '' : trimmed;
    onChange(next === BTW_SYSTEM_PROMPT ? '' : next);
    setDraft(next.length === 0 ? BTW_SYSTEM_PROMPT : next);
  };

  const reset = () => {
    onReset();
    setDraft(BTW_SYSTEM_PROMPT);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label
          className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase"
          htmlFor="ai-btw-system-prompt"
        >
          System prompt /btw
        </Label>
        <Badge
          className="border-2 border-foreground bg-secondary text-[10px] font-black text-secondary-foreground"
          variant="secondary"
        >
          {custom ? 'Tuỳ chỉnh' : 'Mặc định'}
        </Badge>
      </div>

      <Textarea
        className="max-h-48 min-h-24 resize-y border-2 border-foreground text-sm font-bold"
        id="ai-btw-system-prompt"
        maxLength={BTW_SYSTEM_PROMPT_MAX_LENGTH}
        onChange={(event) => setDraft(event.target.value)}
        spellCheck={false}
        value={draft}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold text-muted-foreground">
          {draft.length}/{BTW_SYSTEM_PROMPT_MAX_LENGTH}
        </span>
        <div className="flex items-center gap-1">
          <Button
            disabled={!custom && !dirty}
            onClick={reset}
            size="xs"
            type="button"
            variant="outline"
          >
            Khôi phục mặc định
          </Button>
          <Button disabled={!dirty} onClick={save} size="xs" type="button">
            Lưu
          </Button>
        </div>
      </div>

      <p className="text-[10px] leading-snug font-bold text-muted-foreground">
        Lưu trên máy và gửi cùng mỗi request /btw. Áp dụng cho cuộc trò chuyện
        mới; chat đã có câu trả lời giữ prompt cũ.
      </p>
    </div>
  );
}
