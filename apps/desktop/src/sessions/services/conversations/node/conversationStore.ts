import { ConversationMessage, SessionKind, type ConversationId, type ConversationInfo } from 'contracts';
import { LOCAL_SESSION_OWNER, type Session } from 'local-store';
import { Sequencer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { IAuthHostService } from '../../../../platform/auth/common/auth';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import {
  AppendConversation,
  ListConversations,
  LoadConversation,
  RemoveConversation,
  RenameConversation,
  SearchConversations,
  UpdateConversationMeta,
} from '../common/conversations';

const TITLE_LENGTH = 40;
const PAGE = 500;
const notFound = () => new AppError('not_found', '없는 대화입니다');

function titleOf(messages: readonly ConversationMessage[]): string {
  const text = messages.flatMap((message) => message.parts).find((part) => part['type'] === 'text')?.['text'];
  return typeof text === 'string' ? text.replaceAll(/\s+/g, ' ').trim().slice(0, TITLE_LENGTH) : '새 대화';
}

function toInfo(session: Session): ConversationInfo {
  const parsedKind = SessionKind.safeParse(session.kind);
  return {
    conversationId: session.id,
    title: session.title,
    updatedAt: session.updatedAt,
    ownerId: session.ownerId,
    kind: parsedKind.success ? parsedKind.data : 'chat',
    parentSessionId: session.parentSessionId,
    targetUri: session.targetUri,
    archived: session.archived,
    pinned: session.pinned,
    unread: session.unread,
    metadata: session.metadata,
  };
}

/** 대화를 보관한다. 대화는 언제나 로그인한 계정의 것이고, 작업 폴더마다 따로 본다 */
class ConversationStore extends Disposable {
  private readonly sequence = new Sequencer();

  constructor(
    channel: IWindowChannel,
    private readonly database: IDatabase,
    private readonly workspaces: IWorkspaceHostService,
    private readonly auth: IAuthHostService,
  ) {
    super();
    const { conversations } = database;
    this.register(
      channel.handle(AppendConversation, ({ conversationId, messages, kind, parentSessionId, targetUri, metadata }) =>
        this.sequence.run(conversationId, async () => {
          // 답을 쓰는 중에 로그아웃해도, 그때까지 쓴 답은 원래 계정의 대화에 남는다
          if (!(await this.find(conversationId))) {
            await conversations.createSession({
              id: conversationId,
              title: titleOf(messages),
              workspacePath: this.workspaceId,
              ownerId: this.requireOwner(),
              kind: kind ?? 'chat',
              parentSessionId: parentSessionId ?? '',
              targetUri: targetUri ?? '',
              metadata: metadata ?? {},
            });
          }
          for (const message of messages) {
            await conversations.appendMessage({ id: `${conversationId}/${message.id}`, sessionId: conversationId, role: message.role, payload: message });
          }
        }),
      ),
    );
    this.register(
      channel.handle(LoadConversation, async ({ conversationId }) => {
        await this.require(conversationId);
        return { messages: await this.messagesOf(conversationId) };
      }),
    );
    this.register(
      channel.handle(ListConversations, async ({ kind }) => {
        await this.auth.ready;
        const { ownerId } = this;
        if (ownerId === null) return { conversations: [] };
        // 계정이 없던 때의 대화는 처음 로그인한 계정의 것이 된다
        await conversations.changeOwner(LOCAL_SESSION_OWNER, ownerId);
        return { conversations: (await conversations.listSessions({ workspacePath: this.workspaceId, ownerId, kind, limit: 1000 })).map(toInfo) };
      }),
    );
    this.register(
      channel.handle(SearchConversations, async ({ query, kind }) => ({
        conversations: (await conversations.searchSessions({ query, workspacePath: this.workspaceId, ownerId: this.requireOwner(), kind, limit: 200 })).map(toInfo),
      })),
    );
    this.register(
      channel.handle(RenameConversation, async ({ conversationId, title }) => {
        await this.require(conversationId);
        await conversations.renameSession(conversationId, title);
      }),
    );
    this.register(
      channel.handle(UpdateConversationMeta, async ({ conversationId, ...patch }) => {
        if (!(await this.find(conversationId))) throw notFound();
        await conversations.updateSession(conversationId, patch);
      }),
    );
    this.register(
      channel.handle(RemoveConversation, async ({ conversationId }) => {
        await this.require(conversationId);
        const jobIds = [...new Set((await this.messagesOf(conversationId)).flatMap(({ taskId }) => taskId ?? []))];
        await conversations.deleteSession(conversationId);
        // 시킨 일의 결과와 화면 표시는 세션과 함께 지운다
        if (jobIds.length > 0) {
          await database.records.job_outcomes.remove({ ids: jobIds });
          await database.records.screen_marks.remove({ ids: jobIds });
        }
      }),
    );
  }

  private async messagesOf(conversationId: ConversationId): Promise<ConversationMessage[]> {
    const messages: ConversationMessage[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const rows = await this.database.conversations.listMessages(conversationId, { limit: PAGE, offset });
      for (const { payload } of rows) {
        const parsed = ConversationMessage.safeParse(payload);
        // 옛 모양이라 읽을 수 없는 말 하나 때문에 대화 전체를 못 열게 하지 않는다
        if (parsed.success) messages.push(parsed.data);
        else onUnexpectedError(parsed.error);
      }
      if (rows.length < PAGE) return messages;
    }
  }
  private get workspaceId(): string {
    return this.workspaces.require().id;
  }
  private get ownerId(): string | null {
    return this.auth.current().identity?.userId ?? null;
  }
  private requireOwner(): string {
    if (this.ownerId === null) throw new AppError('needs_sign_in', '로그인해야 대화할 수 있습니다');
    return this.ownerId;
  }
  /** 다른 작업 폴더의 대화는 없는 것으로 친다 */
  private async find(conversationId: ConversationId): Promise<Session | null> {
    const session = await this.database.conversations.getSession(conversationId);
    return session?.workspacePath === this.workspaceId ? session : null;
  }
  /** 다른 계정의 대화도 없는 것으로 친다 */
  private async require(conversationId: ConversationId): Promise<void> {
    if ((await this.find(conversationId))?.ownerId !== this.requireOwner()) throw notFound();
  }
}
hostContributions.register('conversations', ConversationStore, [IWindowChannel, IDatabase, IWorkspaceHostService, IAuthHostService]);
