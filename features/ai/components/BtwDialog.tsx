import { Loader2, RotateCcw, Send, Sparkles, Square, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  type ElementType,
  type KeyboardEvent,
} from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';

import {
  BTW_HISTORY_MAX_MESSAGES,
  BTW_QUESTION_MAX_LENGTH,
  btwFailureCopy,
  type BtwContext,
} from '../btw';
import type {
  BtwChatMessage,
  BtwConversation,
} from '../hooks/useBtwChat';
import { useNarrowPanel } from '../hooks/useNarrowPanel';

export type BtwDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversation: BtwConversation;
  canRiff: boolean;
  canVideo: boolean;
  providerLabel: string;
  onDraftChange: (draft: string) => void;
  onContextChange: (context: BtwContext) => void;
  onSend: () => void;
  onStop: () => void;
  onNewChat: () => void;
};

const CONTEXT_LABELS: Record<BtwContext, string> = {
  none: 'Không',
  riff: 'Câu này',
  video: 'Cả video',
};

const CONTEXT_HINTS: Record<BtwContext, string> = {
  none: 'Chỉ gửi câu hỏi; các lượt sau gửi kèm lịch sử chat.',
  riff: 'Gửi thêm tiêu đề video và câu đang học, kèm mốc thời gian.',
  video:
    'Gửi thêm tiêu đề và toàn bộ transcript; video dài có thể được rút gọn.',
};

const BTW_DESCRIPTION =
  'Hỏi nối tiếp theo video. Chat chỉ nằm trong phiên panel và giữ riêng cho từng video.';

function ChatBubble({ message }: { message: BtwChatMessage }) {
  const user = message.role === 'user';
  return (
    <div className={cn('flex', user ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-lg border-2 px-2.5 py-1.5 text-sm leading-relaxed whitespace-pre-wrap',
          user
            ? 'border-foreground bg-primary text-primary-foreground'
            : 'border-foreground/20 bg-card text-card-foreground',
        )}
      >
        {message.content}
      </div>
    </div>
  );
}

function NewChatButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      aria-label="Cuộc trò chuyện mới"
      onClick={onClick}
      size="icon-sm"
      type="button"
      variant="ghost"
    >
      <RotateCcw aria-hidden="true" />
    </Button>
  );
}

/** Same header copy for the drawer title and the dialog title. */
function BtwHeader({
  Title,
  Description,
  locked,
  onNewChat,
}: {
  Title: ElementType;
  Description: ElementType;
  locked: boolean;
  onNewChat: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-2 text-left">
      <div className="flex flex-col gap-2">
        <Title className="comic-title text-2xl">Hỏi AI</Title>
        <Description className="text-sm">{BTW_DESCRIPTION}</Description>
      </div>
      {locked ? <NewChatButton onClick={onNewChat} /> : null}
    </div>
  );
}

/**
 * Controlled `/btw` chat view; conversation state lives in `useBtwChat`.
 * Narrow panels use a bottom drawer so the chat keeps the full panel width;
 * wide panels keep the centered dialog.
 */
export function BtwDialog({
  open,
  onOpenChange,
  conversation,
  canRiff,
  canVideo,
  providerLabel,
  onDraftChange,
  onContextChange,
  onSend,
  onStop,
  onNewChat,
}: BtwDialogProps) {
  const narrow = useNarrowPanel();
  const loading = conversation.status === 'loading';
  const lastMessage =
    conversation.messages[conversation.messages.length - 1] ?? null;
  const liveText =
    loading
      ? 'Đang trả lời…'
      : lastMessage?.role === 'assistant'
        ? lastMessage.content
        : '';
  const selectedContext: BtwContext = conversation.locked
    ? conversation.context
    : (conversation.context === 'riff' && !canRiff) ||
        (conversation.context === 'video' && !canVideo)
      ? 'none'
      : conversation.context;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const node = scrollRef.current;
    if (node === null) {
      return;
    }
    node.scrollTop = node.scrollHeight;
  }, [
    conversation.failure,
    conversation.messages,
    conversation.status,
    open,
  ]);

  useEffect(() => {
    if (open && conversation.status !== 'loading') {
      inputRef.current?.focus();
    }
  }, [conversation.status, open]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) {
      return;
    }
    if (
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      return;
    }
    event.preventDefault();
    if (conversation.draft.trim().length > 0 && !loading) {
      onSend();
    }
  };

  const body = (
    <>
      <div
        aria-label="Cuộc trò chuyện"
        className={cn(
          'flex flex-col gap-2 overflow-y-auto rounded-lg border-2 border-foreground/20 bg-muted/20 p-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
          narrow ? 'min-h-0 flex-1' : 'max-h-[45dvh] min-h-24',
        )}
        ref={scrollRef}
        role="region"
        tabIndex={0}
      >
        {conversation.messages.length === 0 &&
        !loading &&
        conversation.failure === null ? (
          <div className="flex min-h-20 flex-col items-center justify-center gap-1 px-4 text-center">
            <Sparkles
              aria-hidden="true"
              className="size-4 text-muted-foreground"
            />
            <p className="text-xs font-bold text-muted-foreground">
              Hỏi nối tiếp về video hoặc câu đang học. Chat chỉ nằm trong phiên
              panel.
            </p>
          </div>
        ) : null}

        {conversation.messages.map((message) => (
          <ChatBubble key={message.id} message={message} />
        ))}

        {loading ? (
          <div className="flex justify-start">
            <div className="flex max-w-[85%] items-center gap-2 rounded-lg border-2 border-foreground/20 bg-card px-2.5 py-1.5 text-sm font-bold text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
              Đang trả lời…
            </div>
          </div>
        ) : null}

        {conversation.failure !== null ? (
          <div
            className="flex flex-col gap-1.5 rounded-lg border-2 border-destructive/40 bg-destructive/10 p-2"
            role="alert"
          >
            <p className="text-xs leading-snug font-bold text-destructive">
              {btwFailureCopy(conversation.failure, providerLabel)}
            </p>
            <Button
              className="self-start"
              onClick={onSend}
              size="xs"
              type="button"
              variant="outline"
            >
              Thử lại
            </Button>
          </div>
        ) : null}
      </div>

      <p aria-live="polite" className="sr-only">
        {liveText}
      </p>

      {conversation.locked ? (
        <div className="flex items-center gap-2 rounded-md border-2 border-foreground/20 bg-muted/40 px-2 py-1.5">
          <span className="text-[11px] font-bold text-muted-foreground">
            Ngữ cảnh: {CONTEXT_LABELS[conversation.context]} · đã khoá cho cuộc
            chat này
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase">
            Ngữ cảnh
          </span>
          <ToggleGroup
            aria-label="Ngữ cảnh cho AI"
            className="comic-shadow-sm w-full rounded-lg border-2 border-foreground bg-card p-0.5"
            onValueChange={(values) => {
              const next = values[0];
              if (next === 'none' || next === 'riff' || next === 'video') {
                onContextChange(next);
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
        </div>
      )}

      <div className="flex items-end gap-1.5">
        <Textarea
          aria-label="Câu hỏi"
          autoFocus
          className="max-h-40 min-h-10 resize-none border-2 border-foreground text-sm font-bold"
          disabled={loading}
          maxLength={BTW_QUESTION_MAX_LENGTH}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            conversation.messages.length === 0
              ? 'Hỏi về video hoặc câu đang học…'
              : 'Hỏi tiếp…'
          }
          ref={inputRef}
          spellCheck={false}
          value={conversation.draft}
        />
        {loading ? (
          <Button
            aria-label="Dừng trả lời"
            onClick={onStop}
            size="icon"
            type="button"
            variant="outline"
          >
            <Square aria-hidden="true" />
          </Button>
        ) : (
          <Button
            aria-label="Gửi câu hỏi"
            disabled={conversation.draft.trim().length === 0}
            onClick={onSend}
            size="icon"
            type="button"
          >
            <Send aria-hidden="true" />
          </Button>
        )}
      </div>

      <p className="text-[10px] leading-snug font-bold text-muted-foreground">
        Chỉ gửi câu hỏi + ngữ cảnh đã chọn tới {providerLabel}. Chat chỉ trong
        phiên panel · giữ {BTW_HISTORY_MAX_MESSAGES / 2} lượt gần nhất.
      </p>
    </>
  );

  if (narrow) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
        <DrawerContent className="h-[85dvh] max-h-[85dvh]">
          <DrawerClose
            render={
              <Button
                aria-label="Đóng"
                className="absolute top-2 right-2"
                size="icon-sm"
                type="button"
                variant="ghost"
              />
            }
          >
            <X aria-hidden="true" />
          </DrawerClose>

          <DrawerHeader className="pr-12 pb-0">
            <BtwHeader
              Description={DrawerDescription}
              Title={DrawerTitle}
              locked={conversation.locked}
              onNewChat={onNewChat}
            />
          </DrawerHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pt-2 pb-4">
            {body}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader className="pr-8">
          <BtwHeader
            Description={DialogDescription}
            Title={DialogTitle}
            locked={conversation.locked}
            onNewChat={onNewChat}
          />
        </DialogHeader>

        {body}
      </DialogContent>
    </Dialog>
  );
}
