import {
  AssistantRuntimeProvider,
  ExportedMessageRepository,
  useExternalStoreRuntime,
  WebSpeechSynthesisAdapter,
  type ThreadMessage,
  type ThreadMessageLike,
} from '@assistant-ui/react';
import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Conversation } from '../headless/conversation';
import type { ConversationList } from '../headless/conversationList';
import type { ChatMessage, ConversationState, MessagePart, ToolRecord } from '../headless/types';
import { createAttachmentAdapter, fromChatAttachment, toDictationAdapter, toDraft, type Dictation } from './adapters';
import { ConversationContext, ConversationListContext, SlotsContext, type Slots } from './context';
import { LanguageContext, MESSAGES, type Language } from './messages';
import { findTool, screenOf } from './screenState';

export interface Suggestion {
  /** 누르면 보내는 글 */
  prompt: string;
  /** 없으면 prompt를 보인다 */
  title?: string;
  description?: string;
}

export interface AgentUiProviderProps {
  /** 대화 하나, 또는 createConversationList로 만든 여러 대화 */
  conversation: Conversation | ConversationList;
  language?: Language;
  /** 빈 대화에서 보이는 추천 질문 */
  suggestions?: readonly Suggestion[];
  /** 주면 좋아요·싫어요 단추가 보인다 */
  onFeedback?: (messageId: string, value: 'positive' | 'negative') => void;
  /** 컴퓨터에 있는 목소리로 답변을 읽는 단추를 보인다 */
  speech?: boolean;
  /** 주면 받아쓰기 단추가 보인다 */
  dictation?: Dictation;
  /** 이보다 큰 파일은 붙지 않는다. 기본 20MB */
  maxAttachmentBytes?: number;
  /** 도구 한 줄을 앱이 그린다. null이면 보이지 않는다 */
  renderTool?: (tool: ToolRecord) => ReactNode;
  /** 보낼 때 함께 붙일 것. 메시지의 extra가 된다 */
  takeExtra?: () => unknown;
  /** 보낸 메시지 안에 extra를 그린다 */
  renderExtra?: (extra: unknown) => ReactNode;
  /** 답변 아래에 덧붙일 것. 끝난 답변에만 부른다 */
  renderReplyFooter?: (message: ChatMessage) => ReactNode;
  renderReplyAction?: Slots['renderReplyAction'];
  renderBlockAction?: Slots['renderBlockAction'];
  children: ReactNode;
}

/** 한 구간(text·addition 사이)에 흩어진 생각(reasoning) 조각들을 첫 등장 위치에 하나로 합친다 */
function coalesceParts(parts: readonly MessagePart[]): MessagePart[] {
  const result: MessagePart[] = [];
  let reasoningIndex = -1;
  let reasoningTexts: string[] = [];

  const flushReasoning = () => {
    if (reasoningIndex >= 0) {
      result[reasoningIndex] = { type: 'reasoning', text: reasoningTexts.join('\n\n') };
    }
    reasoningIndex = -1;
    reasoningTexts = [];
  };

  for (const part of parts) {
    if (part.type === 'text') {
      if (part.text.trim() === '') continue;
      flushReasoning();
      result.push(part);
    } else if (part.type === 'addition') {
      flushReasoning();
      result.push(part);
    } else if (part.type === 'reasoning') {
      if (!part.text) continue;
      if (reasoningIndex < 0) {
        reasoningIndex = result.length;
        result.push(part);
      }
      reasoningTexts.push(part.text);
    } else {
      result.push(part);
    }
  }
  flushReasoning();
  return result;
}

/** 우리 메시지를 assistant-ui 모양으로 바꾼다. 도구 상태는 화면이 callId로 직접 찾는다. */
function toThreadMessage(message: ChatMessage, tools: readonly ToolRecord[]): ThreadMessageLike {
  const parts = message.role === 'assistant' ? coalesceParts(message.parts) : message.parts;
  return {
    id: message.id,
    role: message.role,
    content: parts.map((part) =>
      part.type === 'tool'
        ? { type: 'tool-call' as const, toolCallId: part.callId, toolName: findTool(tools, part.callId)?.name ?? '' }
        : part.type === 'addition'
          ? { type: 'tool-call' as const, toolCallId: part.id, toolName: 'user.addition' }
          : part,
    ),
    metadata: { custom: message.quote ? { quote: message.quote } : {} },
    ...(message.role === 'user' && { attachments: (message.attachments ?? []).map(fromChatAttachment) }),
    ...(message.role === 'assistant' && {
      status: message.end ? { type: 'complete' as const, reason: 'stop' as const } : { type: 'running' as const },
    }),
  };
}

// 글자가 들어올 때마다 바뀐 메시지 하나만 다시 만든다
const converted = new WeakMap<ChatMessage, ThreadMessage>();
function convert(message: ChatMessage, tools: readonly ToolRecord[]): ThreadMessage {
  let result = converted.get(message);
  if (!result) {
    result = ExportedMessageRepository.fromBranchableArray([{ message: toThreadMessage(message, tools), parentId: null }]).messages[0]!.message;
    converted.set(message, result);
  }
  return result;
}
const toRepository = ({ tree, tools, headId }: ConversationState): ExportedMessageRepository => ({
  headId,
  messages: tree.map((message) => ({ message: convert(message, tools), parentId: message.parentId })),
});

const noSubscribe = () => () => {};
const noList = () => null;

export function AgentUiProvider({
  conversation: source,
  language = 'ko',
  suggestions,
  onFeedback,
  speech = false,
  dictation,
  maxAttachmentBytes = 20 * 1024 * 1024,
  renderTool,
  takeExtra,
  renderExtra,
  renderReplyFooter,
  renderReplyAction,
  renderBlockAction,
  children,
}: AgentUiProviderProps) {
  const list = 'current' in source ? source : null;
  const listState = useSyncExternalStore(list?.subscribe ?? noSubscribe, list?.getState ?? noList);
  const conversation = 'current' in source ? source.current() : source;
  const screen = screenOf(conversation);
  const state = useSyncExternalStore(screen.subscribe, screen.getState);

  const [speaker] = useState(() => new WebSpeechSynthesisAdapter());
  const attachments = useMemo(() => createAttachmentAdapter(maxAttachmentBytes, MESSAGES[language].attachmentTooLarge), [maxAttachmentBytes, language]);
  const dictationAdapter = useMemo(() => dictation && toDictationAdapter(dictation), [dictation]);
  const threadList = useMemo(() => {
    if (!list || !listState) return undefined;
    const select = <S extends 'regular' | 'archived'>(status: S) =>
      listState.items
        .filter((item) => item.archived === (status === 'archived'))
        .map(({ id, title, phase }) => ({ id, title, status, custom: { phase } }));
    return {
      threadId: listState.currentId,
      threads: select('regular'),
      archivedThreads: select('archived'),
      onSwitchToNewThread: list.create,
      onSwitchToThread: list.open,
      onRename: list.rename,
      onArchive: list.archive,
      onUnarchive: list.unarchive,
      onDelete: list.remove,
    };
  }, [list, listState]);
  const messageRepository = useMemo(() => toRepository(state), [state.tree, state.headId]);
  const submit = useCallback(
    (message: Parameters<typeof toDraft>[0]) => {
      const extra = takeExtra?.();
      conversation.submit({ ...toDraft(message), ...(extra !== undefined && { extra }) });
    },
    [conversation, takeExtra],
  );
  const slots = useMemo(() => ({ renderTool, renderExtra, renderReplyFooter, renderReplyAction, renderBlockAction }), [renderTool, renderExtra, renderReplyFooter, renderReplyAction, renderBlockAction]);
  const queue = useMemo(
    () => ({
      items: state.queue.map(({ id, text }) => ({ id, prompt: text, parts: [{ type: 'text' as const, text }] })),
      steerItems: [],
      enqueue: submit,
      // 실행 중에 보낸 것은 모두 줄을 세운다. 하던 일에 바로 전하는 것은 「지금 보내기」다
      steer: submit,
      move: (id: string) => conversation.sendQueuedNow(id),
      edit: () => {},
      remove: conversation.removeQueued,
    }),
    [conversation, state.queue, submit],
  );

  const runtime = useExternalStoreRuntime<ThreadMessage>({
    messageRepository,
    isRunning: state.phase !== 'idle',
    queue,
    suggestions: suggestions?.map(({ prompt, title, description }) => ({ prompt, title: title ?? prompt, label: description ?? '' })),
    onNew: async (message) => submit(message),
    onEdit: async (message) => {
      if (message.sourceId) void conversation.edit(message.sourceId, toDraft(message));
    },
    onReload: async (parentId) => {
      if (parentId) void conversation.regenerate(parentId);
    },
    onCancel: async () => conversation.cancel(),
    // 갈래를 옮기는 기능을 켜려면 있어야 한다. 실제로 옮기는 일은 아래에서 한다
    setMessages: () => {},
    unstable_onBranchChange: ({ headId }) => {
      if (headId) conversation.showBranch(headId);
    },
    adapters: {
      attachments,
      threadList,
      speech: speech ? speaker : undefined,
      dictation: dictationAdapter,
      feedback: onFeedback && { submit: ({ message, type }) => onFeedback(message.id, type) },
    },
  });

  return (
    <LanguageContext value={language}>
      <ConversationListContext value={list}>
        <ConversationContext value={conversation}>
          <SlotsContext value={slots}>
            <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>
          </SlotsContext>
        </ConversationContext>
      </ConversationListContext>
    </LanguageContext>
  );
}
