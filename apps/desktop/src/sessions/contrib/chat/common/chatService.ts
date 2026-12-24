import type { ConversationList } from 'agent-ui';
import { ClaimId, ContextItem, Limits, Permission, Scope, TaskId, type ConversationId } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 말과 함께 보내는 것. 다시 만들거나 고쳐 보내도 그대로 따라간다 */
export const SentExtra = z.object({
  context: z.array(ContextItem),
  permission: Permission,
  web: Scope.shape.web,
  /** 판정 하나만 다시 볼 때 */
  claimId: ClaimId.nullable().default(null),
  /** 멈춘 일을 이어 하면 그 번호 */
  resume: TaskId.nullable().default(null),
  limits: Limits.nullable().default(null),
});
export type SentExtra = z.infer<typeof SentExtra>;

export const DEFAULT_LIMITS: Limits = { minutes: 60, rounds: 5, cost: null };
export type SendOptions = Pick<SentExtra, 'permission' | 'web'>;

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
  setOptions(change: Partial<SendOptions>): void;
  /** 입력칸에 붙인 조각까지 함께 보낸다. 일하는 중이면 줄을 선다 */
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
}

export type NewContextItem = Pick<ContextItem, 'kind' | 'target'> & Partial<Pick<ContextItem, 'role' | 'preview' | 'use' | 'find'>>;
export const IComposerContext = createServiceIdentifier<IComposerContext>('composerContext');
/** state.context. 입력칸에 붙인 조각. 보내면 메시지로 옮겨 간다 */
export interface IComposerContext {
  readonly items: IObservable<readonly ContextItem[]>;
  /** 같은 자리를 또 붙이면 하나로 둔다 */
  add(item: NewContextItem): ContextItem;
  update(id: string, change: Partial<Pick<ContextItem, 'role' | 'use'>>): void;
  remove(id: string): void;
  take(): ContextItem[];
}
export const ROLES: Readonly<Record<ContextItem['role'], { label: string; detail: string }>> = {
  edit: { label: '고칠 곳', detail: '여기만 고칩니다' },
  verify: { label: '확인할 글', detail: '본문은 두고 각주와 제안만 답니다' },
  reference: { label: '본보기', detail: '모양과 짜임을 따라 합니다' },
  material: { label: '재료', detail: '읽기만 합니다' },
  rule: { label: '지킬 규칙', detail: '일하는 내내 지킵니다' },
};
