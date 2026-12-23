import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Conversation } from '../headless/conversation';
import type { ConversationList } from '../headless/conversationList';
import type { ConversationState } from '../headless/types';

export const ConversationContext = createContext<Conversation | null>(null);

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
