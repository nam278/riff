/**
 * Per-video `/btw` conversations (v1.8, issue #42).
 *
 * Conversations live only in panel memory: closing the dialog keeps them,
 * switching videos and coming back restores them, closing/reloading the panel
 * drops them. Each conversation owns its own draft, context lock and history;
 * the request lifecycle aborts on video change, Stop, New chat or unmount.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  aiFailureKind,
  complete,
  isAiAbortError,
  type AiFailureKind,
} from '@/lib/ai';
import type { Segment } from '@/lib/messages';

import {
  buildBtwContextBlock,
  buildBtwMessages,
  normalizeBtwAnswer,
  normalizeBtwQuestion,
  trimBtwHistory,
  type BtwContext,
  type BtwHistoryMessage,
} from '../btw';
import type { AiConfig } from './useAiConfig';

export type BtwChatMessage = BtwHistoryMessage & { id: number };

export type BtwConversation = {
  messages: BtwChatMessage[];
  /** Selected context; locked to this value after the first answer. */
  context: BtwContext;
  /** Built once on the first successful answer; null for `none`. */
  contextBlock: string | null;
  /** Custom system prompt frozen at the first send; null before that. */
  systemPrompt: string | null;
  /** Sentence frozen when the dialog opened, so playback cannot swap it. */
  pinnedSegment: Segment | null;
  locked: boolean;
  /** Composer draft, kept per video. */
  draft: string;
  status: 'idle' | 'loading' | 'error';
  failure: AiFailureKind | null;
};

type PendingTurn = {
  key: string;
  controller: AbortController;
  previous: BtwConversation;
  question: string;
};

export type BtwChat = {
  open: boolean;
  conversation: BtwConversation;
  canRiff: boolean;
  canVideo: boolean;
  openWith: (question: string) => void;
  setOpen: (open: boolean) => void;
  setDraft: (draft: string) => void;
  setContext: (context: BtwContext) => void;
  send: () => void;
  stop: () => void;
  newChat: () => void;
};

export type BtwChatInput = {
  videoId: string | null;
  ai: AiConfig;
  title: string | null;
  channel: string | null;
  activeSegment: Segment | null;
  segments: Segment[] | null;
  /** Custom prompt from Settings; empty uses the built-in default. */
  systemPrompt: string;
};

const NO_VIDEO_KEY = 'no-video';
/** Keep the most recent conversations only; this is session memory. */
const MAX_CONVERSATIONS = 10;

const EMPTY_CONVERSATION: BtwConversation = {
  messages: [],
  context: 'none',
  contextBlock: null,
  systemPrompt: null,
  pinnedSegment: null,
  locked: false,
  draft: '',
  status: 'idle',
  failure: null,
};

function createConversation(
  activeSegment: Segment | null,
  systemPrompt: string,
): BtwConversation {
  return {
    ...EMPTY_CONVERSATION,
    pinnedSegment: activeSegment,
    systemPrompt,
  };
}

/** Never send a context the current video cannot supply. */
function effectiveContext(
  context: BtwContext,
  activeSegment: Segment | null,
  segments: Segment[] | null,
): BtwContext {
  if (
    context === 'riff' &&
    (activeSegment === null || activeSegment.text.trim().length === 0)
  ) {
    return 'none';
  }
  if (context === 'video' && (segments === null || segments.length === 0)) {
    return 'none';
  }
  return context;
}

export function useBtwChat(input: BtwChatInput): BtwChat {
  const videoKey = input.videoId ?? NO_VIDEO_KEY;
  const [conversations, setConversations] = useState<
    Map<string, BtwConversation>
  >(() => new Map());
  const [open, setOpen] = useState(false);
  const requestRef = useRef(0);
  const idRef = useRef(0);
  const pendingRef = useRef<PendingTurn | null>(null);
  const lastVideoKeyRef = useRef(videoKey);

  const conversation = conversations.get(videoKey) ?? EMPTY_CONVERSATION;

  const updateConversation = useCallback(
    (key: string, update: (latest: BtwConversation) => BtwConversation) => {
      setConversations((previous) => {
        const latest = previous.get(key) ?? EMPTY_CONVERSATION;
        const next = new Map(previous);
        // Refresh insertion order so the Map behaves as an LRU.
        next.delete(key);
        next.set(key, update(latest));
        while (next.size > MAX_CONVERSATIONS) {
          const oldest = next.keys().next().value;
          if (oldest === undefined) {
            break;
          }
          next.delete(oldest);
        }
        return next;
      });
    },
    [],
  );

  /** Invalidate an in-flight turn; optionally put the question back in the draft. */
  const abortPending = useCallback(
    (key: string, restore: boolean) => {
      const pending = pendingRef.current;
      if (pending === null || pending.key !== key) {
        return;
      }
      pendingRef.current = null;
      requestRef.current += 1;
      pending.controller.abort();
      if (!restore) {
        return;
      }
      updateConversation(key, () => ({
        ...pending.previous,
        draft: pending.question,
        status: 'idle',
        failure: null,
      }));
    },
    [updateConversation],
  );

  // A video switch is a hard boundary: abort the old turn, keep its chat,
  // and close the dialog. The old draft is restored for when the learner
  // comes back to that video.
  useEffect(() => {
    if (lastVideoKeyRef.current === videoKey) {
      return;
    }
    const previousKey = lastVideoKeyRef.current;
    lastVideoKeyRef.current = videoKey;
    abortPending(previousKey, true);
    setOpen(false);
  }, [abortPending, videoKey]);

  // Panel closed: there is no memory to preserve, so never restore state.
  useEffect(
    () => () => {
      requestRef.current += 1;
      pendingRef.current?.controller.abort();
      pendingRef.current = null;
    },
    [],
  );

  const openWith = useCallback(
    (question: string) => {
      const seed = normalizeBtwQuestion(question);
      updateConversation(videoKey, (latest) => {
        if (latest.status === 'loading') {
          return latest;
        }
        // A locked chat keeps its pinned context, but a new `/btw question`
        // must still land in the composer for the next turn.
        const base = latest.locked
          ? latest
          : { ...latest, pinnedSegment: input.activeSegment };
        if (seed.length === 0) {
          return base;
        }
        return {
          ...base,
          draft: seed,
          failure: null,
          status: latest.status === 'error' ? 'idle' : latest.status,
        };
      });
      setOpen(true);
    },
    [input.activeSegment, updateConversation, videoKey],
  );

  const setDraft = useCallback(
    (draft: string) => {
      updateConversation(videoKey, (latest) => {
        if (latest.status === 'loading') {
          return latest;
        }
        return {
          ...latest,
          draft,
          failure: null,
          status: latest.status === 'error' ? 'idle' : latest.status,
        };
      });
    },
    [updateConversation, videoKey],
  );

  const setContext = useCallback(
    (context: BtwContext) => {
      updateConversation(videoKey, (latest) => {
        if (latest.locked || latest.status === 'loading') {
          return latest;
        }
        return { ...latest, context };
      });
    },
    [updateConversation, videoKey],
  );

  const newChat = useCallback(() => {
    abortPending(videoKey, false);
    updateConversation(videoKey, () =>
      createConversation(input.activeSegment, input.systemPrompt),
    );
    setOpen(true);
  }, [
    abortPending,
    input.activeSegment,
    input.systemPrompt,
    updateConversation,
    videoKey,
  ]);

  const send = useCallback(() => {
    const snapshot = conversations.get(videoKey) ?? EMPTY_CONVERSATION;
    const question = normalizeBtwQuestion(snapshot.draft);
    if (
      question.length === 0 ||
      snapshot.status === 'loading' ||
      pendingRef.current !== null
    ) {
      return;
    }

    const pinnedSegment = snapshot.pinnedSegment;
    const systemPrompt = snapshot.systemPrompt ?? input.systemPrompt;
    const activeContext = snapshot.locked
      ? snapshot.context
      : effectiveContext(snapshot.context, pinnedSegment, input.segments);
    const contextBlock = snapshot.locked
      ? snapshot.contextBlock
      : buildBtwContextBlock({
          context: activeContext,
          title: input.title,
          channel: input.channel,
          activeSegment: pinnedSegment,
          segments: input.segments,
        });
    const history = snapshot.messages.map(({ role, content }) => ({
      role,
      content,
    }));
    const userMessage: BtwChatMessage = {
      id: ++idRef.current,
      role: 'user',
      content: question,
    };
    const request = ++requestRef.current;
    const controller = new AbortController();
    pendingRef.current = {
      key: videoKey,
      controller,
      previous: snapshot,
      question,
    };

    updateConversation(videoKey, (latest) => ({
      ...latest,
      systemPrompt,
      messages: [...latest.messages, userMessage],
      draft: '',
      status: 'loading',
      failure: null,
    }));

    void (async () => {
      const pending = pendingRef.current;
      if (pending === null) {
        return;
      }

      const fail = (failure: AiFailureKind) => {
        if (requestRef.current !== request) {
          return;
        }
        pendingRef.current = null;
        // Roll back to the turn before the optimistic user bubble.
        updateConversation(videoKey, () => ({
          ...snapshot,
          draft: question,
          status: 'error',
          failure,
        }));
      };

      try {
        const config = await input.ai.getRequestConfig();
        if (requestRef.current !== request) {
          return;
        }
        if (config === null) {
          fail('not-configured');
          return;
        }

        const completion = await complete(config.provider, {
          apiKey: config.apiKey,
          model: config.model,
          effort: config.effort,
          messages: buildBtwMessages({
            question,
            history,
            contextBlock,
            systemPrompt,
          }),
          sessionId: input.ai.sessionId,
          signal: pending.controller.signal,
        });
        if (requestRef.current !== request) {
          return;
        }

        const answer = normalizeBtwAnswer(completion.text);
        if (answer === null) {
          fail('empty');
          return;
        }

        const assistantMessage: BtwChatMessage = {
          id: ++idRef.current,
          role: 'assistant',
          content: answer,
        };
        pendingRef.current = null;
        updateConversation(videoKey, (latest) => ({
          ...latest,
          // `latest` already holds the optimistic user bubble.
          messages: trimBtwHistory([...latest.messages, assistantMessage]),
          context: activeContext,
          contextBlock,
          systemPrompt,
          locked: true,
          draft: '',
          status: 'idle',
          failure: null,
        }));
      } catch (error) {
        if (requestRef.current !== request || isAiAbortError(error)) {
          return;
        }
        fail(aiFailureKind(error));
      }
    })();
  }, [
    conversations,
    input.ai,
    input.channel,
    input.segments,
    input.systemPrompt,
    input.title,
    updateConversation,
    videoKey,
  ]);

  const stop = useCallback(() => {
    abortPending(videoKey, true);
  }, [abortPending, videoKey]);

  const canRiff =
    conversation.pinnedSegment !== null &&
    conversation.pinnedSegment.text.trim().length > 0;
  const canVideo = input.segments !== null && input.segments.length > 0;

  return {
    open,
    conversation,
    canRiff,
    canVideo,
    openWith,
    setOpen,
    setDraft,
    setContext,
    send,
    stop,
    newChat,
  };
}
