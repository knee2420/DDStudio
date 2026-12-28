import { ConversationMessage, type ConversationId } from 'contracts';
import { Sequencer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { AppendConversation, ListConversations, LoadConversation, RemoveConversation, RenameConversation } from '../common/conversations';

const TITLE_LENGTH = 40;
const PAGE = 500;

function titleOf(messages: readonly ConversationMessage[]): string {
  const text = messages.flatMap((message) => message.parts).find((part) => part['type'] === 'text')?.['text'];
  return typeof text === 'string' ? text.replaceAll(/\s+/g, ' ').trim().slice(0, TITLE_LENGTH) : '새 대화';
}

/** 대화를 보관한다. 에이전트가 한 일은 여기 적지 않고 줄의 번호만 남긴다 */
class ConversationStore extends Disposable {
  private readonly sequence = new Sequencer();

  constructor(
    channel: IWindowChannel,
    private readonly database: IDatabase,
    private readonly workspaces: IWorkspaceHostService,
  ) {
    super();
    const { conversations } = database;
    this.register(
      channel.handle(AppendConversation, ({ conversationId, messages }) =>
        this.sequence.run(conversationId, async () => {
          if (!(await this.has(conversationId))) await conversations.createSession({ id: conversationId, title: titleOf(messages), workspacePath: this.workspaceId });
          for (const message of messages) await conversations.appendMessage({ id: `${conversationId}/${message.id}`, sessionId: conversationId, role: message.role, payload: message });
        }),
      ),
    );
    this.register(
      channel.handle(LoadConversation, async ({ conversationId }) => {
        await this.require(conversationId);
        const messages: ConversationMessage[] = [];
        for (let offset = 0; ; offset += PAGE) {
          const rows = await conversations.listMessages(conversationId, { limit: PAGE, offset });
          for (const { payload } of rows) {
            const parsed = ConversationMessage.safeParse(payload);
            // 옛 모양이라 읽을 수 없는 말 하나 때문에 대화 전체를 못 열게 하지 않는다
            if (parsed.success) messages.push(parsed.data);
            else onUnexpectedError(parsed.error);
          }
          if (rows.length < PAGE) return { messages };
        }
      }),
    );
    this.register(channel.handle(ListConversations, async () => ({ conversations: (await this.list()).map(({ id, title, updatedAt }) => ({ conversationId: id, title, updatedAt })) })));
    this.register(
      channel.handle(RenameConversation, async ({ conversationId, title }) => {
        await this.require(conversationId);
        await conversations.renameSession(conversationId, title);
      }),
    );
    this.register(
      channel.handle(RemoveConversation, async ({ conversationId }) => {
        await this.require(conversationId);
        await conversations.deleteSession(conversationId);
      }),
    );
  }

  private get workspaceId(): string {
    return this.workspaces.require().id;
  }
  private list() {
    return this.database.conversations.listSessions({ workspacePath: this.workspaceId, limit: 1000 });
  }
  /** 다른 작업 폴더의 대화는 없는 것으로 친다 */
  private async has(conversationId: ConversationId): Promise<boolean> {
    return (await this.list()).some(({ id }) => id === conversationId);
  }
  private async require(conversationId: ConversationId): Promise<void> {
    if (!(await this.has(conversationId))) throw new AppError('not_found', '없는 대화입니다');
  }
}
hostContributions.register('conversations', ConversationStore, [IWindowChannel, IDatabase, IWorkspaceHostService]);
