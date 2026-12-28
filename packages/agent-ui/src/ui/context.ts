import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { Conversation } from '../headless/conversation';
import type { ConversationList } from '../headless/conversationList';
import type { ChatMessage, ConversationState, ToolRecord } from '../headless/types';

export const ConversationContext = createContext<Conversation | null>(null);

/** 앱이 대신 그리는 것 */
export interface Slots {
  renderTool?: (tool: ToolRecord) => ReactNode;
  renderExtra?: (extra: unknown) => ReactNode;
  renderReplyFooter?: (message: ChatMessage) => ReactNode;
}
export const SlotsContext = createContext<Slots>({});

export const ConversationListContext = createContext<ConversationList | null>(null);

export function useConversation(): Conversation {
  const conversation = useContext(ConversationContext);
  if (!conversation) throw new Error('AgentUiProvider 안에서 쓰세요');
  return conversation;
}
export function useConversationState(): ConversationState {
  const { subscribe, getState } = useConversation();
  return useSyncExternalStore(subscribe, getState);
}
