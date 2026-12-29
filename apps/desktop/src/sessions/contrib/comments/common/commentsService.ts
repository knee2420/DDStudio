import type { createComments, NewReply, NewThread } from 'comment';
import type { Anchor, CommentId, CommentMaterial, CommentThread, ThreadId, Uri } from 'contracts';
import type { IObservable } from '../../../../base/common/observable';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 아직 달지 않은 자리 */
export interface CommentDraftPlace {
  uri: Uri;
  anchor: Anchor | null;
  quote: string;
}
/** 매니저가 지금 하는 일 */
export interface AnswerProgress {
  text: string;
  materials: readonly CommentMaterial[];
}

export const ICommentsService = createServiceIdentifier<ICommentsService>('commentsService');
export interface ICommentsService {
  readonly threads: IObservable<readonly CommentThread[]>;
  of(uri: Uri): IObservable<readonly CommentThread[]>;
  readonly active: IObservable<ThreadId | null>;
  setActive(threadId: ThreadId | null): void;
  /** 글을 쓰는 중인 새 자리 */
  readonly draft: IObservable<CommentDraftPlace | null>;
  startDraft(view: IDocumentView, at?: { anchor: Anchor; quote: string }): void;
  cancelDraft(): void;

  open(thread: NewThread): Promise<CommentThread>;
  reply(threadId: ThreadId, reply: NewReply): Promise<void>;
  /** 규칙은 `comment` 패키지에 있다. 바뀐 것만 저장한다 */
  change(threadId: ThreadId, change: (thread: CommentThread, rules: ReturnType<typeof createComments>) => CommentThread | null): Promise<void>;
  /** 마무리하면 글 위의 창도 닫는다 */
  resolve(threadId: ThreadId, isResolved: boolean): Promise<void>;
  remove(threadId: ThreadId): Promise<void>;

  readonly progress: IObservable<ReadonlyMap<ThreadId, AnswerProgress>>;
  stop(threadId: ThreadId): void;
  /** 초안을 본문에 넣거나 뺀다 */
  adopt(threadId: ThreadId, commentId: CommentId): Promise<void>;
  withdraw(threadId: ThreadId, commentId: CommentId): Promise<void>;
}
