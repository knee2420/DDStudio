import type { Anchor, CommentId, CommentMaterial, CommentThread, TaskId, Uri } from 'contracts';

export interface CommentsOptions {
  createId(): string;
  now(): number;
  /** 사람의 이름 */
  me: string;
}

export interface NewThread {
  uri: Uri;
  /** 없으면 문서 전체에 단다 */
  anchor: Anchor | null;
  quote?: string;
  /** 첫 댓글 */
  text: string;
  attached?: readonly CommentMaterial[];
}
export interface NewReply {
  text: string;
  attached?: readonly CommentMaterial[];
}
export interface AnswerResult {
  text: string;
  /** 본문에 넣을 글. 없으면 말뿐인 답 */
  draft?: string | null;
  evidence?: readonly CommentMaterial[];
}

/** 모두 바뀐 새 값을 돌려준다. 받은 것은 고치지 않는다 */
export interface Comments {
  openThread(thread: NewThread): CommentThread;
  reply(thread: CommentThread, reply: NewReply): CommentThread;
  editComment(thread: CommentThread, id: CommentId, text: string): CommentThread;
  /** 묶음에 남는 것이 없으면 null */
  removeComment(thread: CommentThread, id: CommentId): CommentThread | null;
  setResolved(thread: CommentThread, isResolved: boolean): CommentThread;
  toggleReaction(thread: CommentThread, id: CommentId, reaction: string): CommentThread;

  /** 에이전트가 답을 쓰기 시작했다 */
  startAnswer(thread: CommentThread, answer: { name: string; role: string; taskId: TaskId | null }): { thread: CommentThread; id: CommentId };
  finishAnswer(thread: CommentThread, id: CommentId, result: AnswerResult): CommentThread;
  failAnswer(thread: CommentThread, id: CommentId, problem: string): CommentThread;
  /** 앱이 꺼져 끝나지 않은 답을 끊긴 것으로 바꾼다. 없으면 받은 것 그대로 */
  cutAnswers(thread: CommentThread): CommentThread;

  /** 본문에 넣었다. replaced는 그 자리에 있던 글 */
  adoptDraft(thread: CommentThread, id: CommentId, replaced: string): CommentThread;
  /** 본문에서 뺐다. discard면 다시 권하지 않는다 */
  withdrawDraft(thread: CommentThread, id: CommentId, discard?: boolean): CommentThread;
}

/** 부를 수 있는 이름 하나 */
export interface Mentionable {
  id: string;
  name: string;
  /** 다르게 불러도 알아듣는 말 */
  aliases?: readonly string[];
}
export interface Mention<T extends Mentionable = Mentionable> {
  who: T;
  start: number;
  end: number;
}
