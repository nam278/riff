import { Loader2, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  aiFailureKind,
  complete,
  isAiAbortError,
  type AiFailureKind,
} from '@/lib/ai';
import type { Segment } from '@/lib/messages';

import {
  BTW_QUESTION_MAX_LENGTH,
  buildBtwMessages,
  btwFailureCopy,
  normalizeBtwAnswer,
  normalizeBtwQuestion,
  type BtwContext,
} from '../btw';
import type { AiConfig } from '../hooks/useAiConfig';

export type BtwDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialQuestion: string;
  ai: AiConfig;
  title: string | null;
  channel: string | null;
  activeSegment: Segment | null;
  segments: Segment[] | null;
};

type BtwStatus = 'idle' | 'loading' | 'ready' | 'error';

const CONTEXT_HINTS: Record<BtwContext, string> = {
  none: 'Chỉ gửi câu hỏi.',
  riff: 'Gửi thêm tiêu đề video và câu đang học, kèm mốc thời gian.',
  video:
    'Gửi thêm tiêu đề và toàn bộ transcript; video dài có thể được rút gọn.',
};

/** One-shot `/btw` question dialog (v1.8). Owns nothing outside its open state. */
export function BtwDialog({
  open,
  onOpenChange,
  initialQuestion,
  ai,
  title,
  channel,
  activeSegment,
  segments,
}: BtwDialogProps) {
  const [question, setQuestion] = useState(initialQuestion);
  const [context, setContext] = useState<BtwContext>('none');
  const [status, setStatus] = useState<BtwStatus>('idle');
  const [answer, setAnswer] = useState<string | null>(null);
  const [failure, setFailure] = useState<AiFailureKind | null>(null);
  const requestRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  // The video keeps playing behind the modal. Freeze the sentence the learner
  // opened the dialog with so "Câu này" does not silently change while typing.
  const [riffSegment] = useState(activeSegment);

  const canRiff =
    riffSegment !== null && riffSegment.text.trim().length > 0;
  const canVideo = segments !== null && segments.length > 0;
  // Props can change under an open dialog (for example the last riff ends).
  // Never send a context the UI currently disables.
  const selectedContext: BtwContext =
    (context === 'riff' && !canRiff) || (context === 'video' && !canVideo)
      ? 'none'
      : context;

  const abort = useCallback(() => {
    requestRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  useEffect(() => {
    if (open) {
      return;
    }
    abort();
  }, [abort, open]);

  useEffect(() => abort, [abort]);

  const ask = useCallback(async () => {
    const text = normalizeBtwQuestion(question);
    if (text.length === 0 || status === 'loading') {
      return;
    }

    const request = ++requestRef.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setStatus('loading');
    setAnswer(null);
    setFailure(null);

    try {
      const config = await ai.getRequestConfig();
      if (request !== requestRef.current) {
        return;
      }
      if (config === null) {
        setStatus('error');
        setFailure('not-configured');
        return;
      }

      const completion = await complete(config.provider, {
        apiKey: config.apiKey,
        model: config.model,
        effort: config.effort,
        messages: buildBtwMessages({
          question: text,
          context: selectedContext,
          title,
          channel,
          activeSegment: riffSegment,
          segments,
        }),
        sessionId: ai.sessionId,
        signal: controller.signal,
      });
      if (request !== requestRef.current) {
        return;
      }

      const nextAnswer = normalizeBtwAnswer(completion.text);
      if (nextAnswer === null) {
        setStatus('error');
        setFailure('empty');
        return;
      }
      setAnswer(nextAnswer);
      setStatus('ready');
    } catch (error) {
      if (request !== requestRef.current || isAiAbortError(error)) {
        return;
      }
      setStatus('error');
      setFailure(aiFailureKind(error));
    } finally {
      if (request === requestRef.current) {
        controllerRef.current = null;
      }
    }
  }, [
    ai,
    channel,
    question,
    riffSegment,
    segments,
    selectedContext,
    status,
    title,
  ]);

  const stop = useCallback(() => {
    abort();
    setStatus('idle');
  }, [abort]);

  const loading = status === 'loading';
  const canAsk = question.trim().length > 0 && !loading;

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="comic-title text-2xl">Hỏi AI</DialogTitle>
          <DialogDescription className="text-sm">
            Hỏi một lần, không lưu lịch sử. AI chỉ thấy ngữ cảnh bạn chọn.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <Label
            className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase"
            htmlFor="btw-question"
          >
            Câu hỏi
          </Label>
          <Textarea
            autoFocus
            className="max-h-32 min-h-16 resize-none border-2 border-foreground text-sm font-bold"
            disabled={loading}
            id="btw-question"
            maxLength={BTW_QUESTION_MAX_LENGTH}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Tóm tắt video này…"
            spellCheck={false}
            value={question}
          />

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase">
              Ngữ cảnh
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">
              {question.length}/{BTW_QUESTION_MAX_LENGTH}
            </span>
          </div>
          <ToggleGroup
            aria-label="Ngữ cảnh cho AI"
            className="comic-shadow-sm w-full rounded-lg border-2 border-foreground bg-card p-0.5"
            onValueChange={(values) => {
              const next = values[0];
              if (next === 'none' || next === 'riff' || next === 'video') {
                setContext(next);
              }
            }}
            value={[selectedContext]}
          >
            <ToggleGroupItem
              className="h-7 flex-1 rounded-md px-1 text-[11px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
              disabled={loading}
              value="none"
            >
              Không
            </ToggleGroupItem>
            <ToggleGroupItem
              className="h-7 flex-1 rounded-md px-1 text-[11px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
              disabled={loading || !canRiff}
              value="riff"
            >
              Câu này
            </ToggleGroupItem>
            <ToggleGroupItem
              className="h-7 flex-1 rounded-md px-1 text-[11px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
              disabled={loading || !canVideo}
              value="video"
            >
              Cả video
            </ToggleGroupItem>
          </ToggleGroup>
          <p className="text-[10px] leading-snug font-bold text-muted-foreground">
            {CONTEXT_HINTS[selectedContext]}
          </p>

          <div className="flex items-center gap-1.5">
            <Button
              className="flex-1"
              disabled={!canAsk}
              onClick={() => {
                void ask();
              }}
              type="button"
            >
              {loading ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <Sparkles aria-hidden="true" />
              )}
              Hỏi
            </Button>
            {loading ? (
              <Button onClick={stop} type="button" variant="outline">
                Dừng
              </Button>
            ) : null}
          </div>

          {failure !== null ? (
            <div className="flex flex-col gap-1.5 rounded-lg border-2 border-destructive/40 bg-destructive/10 p-2">
              <p
                className="text-xs leading-snug font-bold text-destructive"
                role="alert"
              >
                {btwFailureCopy(failure, ai.providerLabel)}
              </p>
              {failure !== null ? (
                <Button
                  className="self-start"
                  onClick={() => {
                    void ask();
                  }}
                  size="xs"
                  type="button"
                  variant="outline"
                >
                  Thử lại
                </Button>
              ) : null}
            </div>
          ) : null}

          {loading ? (
            <p className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
              Đang hỏi…
            </p>
          ) : null}

          {/* Persistently mounted so screen readers announce the async answer. */}
          <p aria-live="polite" className="sr-only">
            {loading ? 'Đang hỏi…' : (answer ?? '')}
          </p>

          {answer !== null ? (
            <div className="flex flex-col gap-1">
              <p className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase">
                Trả lời
              </p>
              <div
                aria-label="Câu trả lời"
                className="max-h-[40dvh] overflow-y-auto rounded-lg border-2 border-foreground/20 bg-muted/30 p-2.5 text-sm leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                role="region"
                tabIndex={0}
              >
                {answer}
              </div>
            </div>
          ) : null}
        </div>

        <p className="text-[10px] leading-snug font-bold text-muted-foreground">
          Chỉ gửi câu hỏi và ngữ cảnh bạn chọn tới {ai.providerLabel}. Không
          lưu lịch sử, không dùng cho bản dịch.
        </p>
      </DialogContent>
    </Dialog>
  );
}
