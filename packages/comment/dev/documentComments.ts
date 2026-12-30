import { CommentError, createComments } from '../src/index';
import type { Anchor, Comment, CommentId, CommentMaterial, CommentThread, TaskId, Uri } from 'contracts';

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

/** 앱이 `comment`를 이어 붙이는 본보기. `comment`의 규칙에 문서의 자리, 붙인 자료와 근거, 본문에 넣는 초안을 더한다 */
export function createCommentRules(options: { createId(): string; now(): number; me: string }) {
  const base = createComments<Comment, CommentThread>({ ...options, extra: () => ({ attached: [], evidence: [], draft: null, taskId: null }) });
  const draftOf = ({ draft }: Comment) => {
    if (!draft) throw new CommentError('본문에 넣을 글이 없는 답입니다');
    return draft;
  };
  return {
    ...base,
    openThread: ({ uri, anchor, quote = '', text, attached = [] }: NewThread): CommentThread => base.openThread({ uri, anchor, quote }, { text, attached: [...attached] }),
    reply: (thread: CommentThread, { text, attached = [] }: NewReply): CommentThread => base.reply(thread, { text, attached: [...attached] }),
    startAnswer: (thread: CommentThread, answer: { name: string; role: string; taskId: TaskId | null }) => base.startAnswer(thread, answer),
    finishAnswer: (thread: CommentThread, id: CommentId, { text, draft, evidence = [] }: AnswerResult): CommentThread =>
      base.finishAnswer(thread, id, { text, evidence: [...evidence], draft: draft?.trim() ? { text: draft.trim(), state: 'waiting', replaced: null } : null }),
    /** 앱이 꺼져 끝나지 않은 답 */
    cutAnswers: (thread: CommentThread): CommentThread => base.cutAnswers(thread, '앱이 꺼져 끊겼습니다'),

    /** 본문에 넣었다. replaced는 그 자리에 있던 글 */
    adoptDraft(thread: CommentThread, id: CommentId, replaced: string): CommentThread {
      // 한 자리에 둘을 넣을 수는 없다
      const comments = thread.comments.map((comment) => (comment.draft?.state === 'adopted' ? { ...comment, draft: { ...comment.draft, state: 'waiting' as const, replaced: null } } : comment));
      return base.changeExtra({ ...thread, comments }, id, (comment) => ({ draft: { ...draftOf(comment), state: 'adopted', replaced } }));
    },
    /** 본문에서 뺐다. discard면 다시 권하지 않는다 */
    withdrawDraft: (thread: CommentThread, id: CommentId, discard = false): CommentThread =>
      base.changeExtra(thread, id, (comment) => ({ draft: { ...draftOf(comment), state: discard ? 'discarded' : 'waiting', replaced: null } })),
  };
}
export type CommentRules = ReturnType<typeof createCommentRules>;

/** 본문에 들어가 있는 초안 */
export const adoptedOf = (thread: CommentThread): Comment | null => thread.comments.find(({ draft }) => draft?.state === 'adopted') ?? null;
