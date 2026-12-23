import { AssistantRuntimeProvider, useExternalStoreRuntime, type AppendMessage, type ThreadMessageLike } from '@assistant-ui/react';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { Conversation } from '../headless/conversation';
import type { ChatMessage, ToolRecord } from '../headless/types';
import { ConversationContext } from './context';
import { LanguageContext, type Language } from './messages';

/** 우리 메시지를 assistant-ui 모양으로 바꾼다. 도구 상태는 화면이 callId로 직접 찾는다. */
function toThreadMessage(message: ChatMessage, tools: ReadonlyMap<string, ToolRecord>): ThreadMessageLike {
  return {
    id: message.id,
    role: message.role,
    content: message.parts.map((part) =>
      part.type === 'text' ? part : { type: 'tool-call' as const, toolCallId: part.callId, toolName: tools.get(part.callId)?.name ?? '' },
    ),
    ...(message.role === 'assistant' && {
      status: message.end ? { type: 'complete' as const, reason: 'stop' as const } : { type: 'running' as const },
    }),
  };
}

const textOf = (message: AppendMessage) => message.content.map((part) => (part.type === 'text' ? part.text : '')).join('');

export function AgentUiProvider({ conversation, language = 'ko', children }: { conversation: Conversation; language?: Language; children: ReactNode }) {
  const state = useSyncExternalStore(conversation.subscribe, conversation.getState);
  const messages = useMemo(() => {
    const tools = new Map(state.tools.map((tool) => [tool.callId, tool]));
    return state.messages.map((message) => toThreadMessage(message, tools));
  }, [state.messages, state.tools]);

  const runtime = useExternalStoreRuntime<ThreadMessageLike>({
    messages,
    convertMessage: (message) => message,
    isRunning: state.phase !== 'idle',
    onNew: async (message) => void conversation.send(textOf(message)),
    onCancel: async () => conversation.cancel(),
  });

  return (
    <LanguageContext value={language}>
      <ConversationContext value={conversation}>
        <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>
      </ConversationContext>
    </LanguageContext>
  );
}
