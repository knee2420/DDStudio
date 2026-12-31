import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { Conversation } from '../headless/conversation';
import type { ConversationList } from '../headless/conversationList';
import type { ChatMessage, ConversationState, ToolRecord } from '../headless/types';
import { screenOf } from './screenState';

export const ConversationContext = createContext<Conversation | null>(null);

/** 답의 한 덩이. 제목이면 그 절 전체다 */
export interface ReplyBlock {
  kind: 'section' | 'paragraph' | 'item';
  read(): string;
}
/** 앱이 대신 그리는 것 */
export interface Slots {
  renderTool?: (tool: ToolRecord) => ReactNode;
  renderExtra?: (extra: unknown) => ReactNode;
  renderReplyFooter?: (message: ChatMessage) => ReactNode;
  /** 답의 단추 줄에 더할 것. text는 답의 글 전체 */
  renderReplyAction?: (message: ChatMessage, text: string) => ReactNode;
  /** 답의 제목·문단·항목에 마우스를 올렸을 때 */
  renderBlockAction?: (block: ReplyBlock) => ReactNode;
}
export const SlotsContext = createContext<Slots>({});

export const ConversationListContext = createContext<ConversationList | null>(null);

export function useConversation(): Conversation {
  const conversation = useContext(ConversationContext);
  if (!conversation) throw new Error('AgentUiProvider 안에서 쓰세요');
  return conversation;
}
export function useConversationState(): ConversationState {
  const { subscribe, getState } = screenOf(useConversation());
  return useSyncExternalStore(subscribe, getState);
}
/** 고른 것이 바뀔 때만 다시 그린다. select는 바뀌지 않았으면 같은 것을 돌려줘야 한다 */
export function useConversationPart<T>(select: (state: ConversationState) => T): T {
  const { subscribe, getState } = screenOf(useConversation());
  return useSyncExternalStore(subscribe, () => select(getState()));
}
