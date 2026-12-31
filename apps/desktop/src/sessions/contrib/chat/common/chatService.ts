import type { ConversationList } from 'agent-ui';
import { ApprovalPolicy, ClaimId, ContextItem, ExecutionPolicy, Limits, Permission, Scope, TaskId, type ConversationId } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { SentContext, type NewContextItem } from '../../../services/contextSources/common/contextSources';

/** 말과 함께 보내는 것. 다시 만들거나 고쳐 보내도 그대로 따라간다 */
export const SentExtra = z.object({
  /** 입력칸에 붙인 조각 */
  context: z.array(ContextItem),
  /** 그때 입력창 위에 걸어 둔 것. 옛 메시지에는 없다 */
  sent: SentContext.nullable().default(null),
  permission: Permission,
  execution: ExecutionPolicy.optional(),
  approval: ApprovalPolicy.optional(),
  /** 걸어 둔 것과 다르게 할 때만 */
  web: Scope.shape.web.nullable().default(null),
  /** 판정 하나만 다시 볼 때 */
  claimId: ClaimId.nullable().default(null),
  /** 멈춘 일을 이어 하면 그 번호 */
  resume: TaskId.nullable().default(null),
  limits: Limits.nullable().default(null),
});
export type SentExtra = z.infer<typeof SentExtra>;

export const DEFAULT_LIMITS: Limits = { minutes: 60, rounds: 5, cost: null };
export type SendOptions = Pick<SentExtra, 'permission'>;

/** 보고 있는 대화의 마지막 일 */
export interface CurrentTask {
  conversationId: ConversationId;
  taskId: TaskId | null;
  running: boolean;
}

export const IChatService = createServiceIdentifier<IChatService>('chatService');
/** 대화와, 대화마다 하고 있는 일. 화면을 닫아도 일은 이어진다 */
export interface IChatService {
  /** 작업 폴더가 열리기 전에는 null */
  readonly list: IObservable<ConversationList | null>;
  readonly current: IObservable<CurrentTask | null>;
  readonly options: IObservable<SendOptions>;
  /** 문서에 딸리지 않은 대화 가운데 마지막으로 보던 것을 연다. 없으면 새로 만든다 */
  showMain(): void;
  /** 그 대화에서 시킨 일들 */
  jobsOf(conversationId: ConversationId): readonly TaskId[];
  setOptions(change: Partial<SendOptions>): void;
  /** 입력칸에 붙인 조각까지 함께, 문서에 딸리지 않은 대화에 보낸다. 일하는 중이면 줄을 선다 */
  send(prompt: string, extra?: Partial<SentExtra>): void;
  /** 입력칸의 것을 꺼낸다. 꺼내면 비워진다 */
  takeExtra(): SentExtra;
  /** 하던 일을 멈추지 않고 전한다 */
  addMessage(text: string): Promise<void>;
  cancel(): void;
  resume(taskId: TaskId, limits?: Limits | null): void;
  /** 그 답변이 어느 일의 것인지 */
  taskOf(messageId: string): TaskId | null;
  /** 보고 있는 갈래의 마지막 답변인지 */
  isLastReply(messageId: string): boolean;
  /** 제목·메시지 본문으로 현재 계정의 대화를 검색한다 */
  search(query: string): Promise<ConversationId[]>;
  /** 대화 전문을 Markdown 문자열로 만든다 */
  formatMarkdown(conversationId: ConversationId): Promise<string>;
}

export const IComposerContext = createServiceIdentifier<IComposerContext>('composerContext');
/** state.context. 입력칸에 붙인 조각. 보내면 메시지로 옮겨 간다 */
export interface IComposerContext {
  readonly items: IObservable<readonly ContextItem[]>;
  /** 지금 문서에서 골라 둔 것. 고른 것을 따라 바뀌고, 말을 보내면 함께 간다 */
  readonly picked: IObservable<readonly ContextItem[]>;
  /** 같은 자리를 또 붙이면 하나로 둔다 */
  add(item: NewContextItem): ContextItem;
  update(id: string, change: Partial<Pick<ContextItem, 'role' | 'use'>>): void;
  remove(id: string): void;
  /** 고른 것을 조각으로 붙여 두고 선택을 푼다. 이어서 다른 곳을 더 고를 수 있다 */
  keepPicked(change?: { id: string; role: ContextItem['role'] }): void;
  dropPicked(): void;
  /** 붙여 둔 것만 꺼낸다 */
  take(): ContextItem[];
  /** 골라 둔 것을 꺼내고 선택을 푼다 */
  takePicked(): ContextItem[];
}
