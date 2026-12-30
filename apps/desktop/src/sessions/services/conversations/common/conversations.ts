import { ConversationId, ConversationInfo, ConversationMessage, SessionKind } from 'contracts';
import { z } from 'zod';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { defineRequest } from '../../../../platform/ipc/common/ipc';

/** 처음 남기는 대화면 새로 만든다. 제목은 첫 말에서 짓는다 */
export const AppendConversation = defineRequest('workbench.conversation.append', {
  conversationId: ConversationId,
  messages: z.array(ConversationMessage),
  kind: SessionKind.optional(),
  parentSessionId: z.string().optional(),
  targetUri: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
/** 앞의 말이 먼저 온다 */
export const LoadConversation = defineRequest('workbench.conversation.load', { conversationId: ConversationId }, { messages: z.array(ConversationMessage) });
/** 이 작업 폴더와 현재 소유 계정의 것만. 고정 우선 + 최근에 바뀐 차례 */
export const ListConversations = defineRequest(
  'workbench.conversation.list',
  { kind: SessionKind.optional() },
  { conversations: z.array(ConversationInfo) },
);
/** 제목 또는 메시지 본문에서 찾는다 */
export const SearchConversations = defineRequest(
  'workbench.conversation.search',
  { query: z.string(), kind: SessionKind.optional() },
  { conversations: z.array(ConversationInfo) },
);
export const RenameConversation = defineRequest('workbench.conversation.rename', { conversationId: ConversationId, title: z.string().min(1) });
export const UpdateConversationMeta = defineRequest('workbench.conversation.updateMeta', {
  conversationId: ConversationId,
  title: z.string().min(1).optional(),
  archived: z.boolean().optional(),
  pinned: z.boolean().optional(),
  unread: z.boolean().optional(),
  targetUri: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export const RemoveConversation = defineRequest('workbench.conversation.remove', { conversationId: ConversationId });

/** 비우면 새 대화 */
export const OpenConversation = defineCommand<{ conversationId: ConversationId | null }>('conversation.open');
