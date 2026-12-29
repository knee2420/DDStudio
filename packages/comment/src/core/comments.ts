import type { Comment, CommentId, CommentThread } from 'contracts';
import type { Comments, CommentsOptions } from '../contract/types';

/** 규칙에 맞지 않는 부탁. 화면에 그대로 보여도 되는 말이다 */
export class CommentError extends Error {
  override readonly name = 'CommentError';
}

const need = (text: string): string => {
  const trimmed = text.trim();
  if (trimmed === '') throw new CommentError('빈 댓글은 달 수 없습니다');
  return trimmed;
};

export function createComments({ createId, now, me }: CommentsOptions): Comments {
  const touch = (thread: CommentThread, change: Partial<CommentThread>): CommentThread => ({ ...thread, ...change, updatedAt: now() });
  const change = (thread: CommentThread, id: CommentId, edit: (comment: Comment) => Partial<Comment>): CommentThread => {
    if (!thread.comments.some((comment) => comment.commentId === id)) throw new CommentError('없는 댓글입니다');
    return touch(thread, { comments: thread.comments.map((comment) => (comment.commentId === id ? { ...comment, ...edit(comment) } : comment)) });
  };
  const write = (given: Pick<Comment, 'author' | 'text'> & Partial<Comment>): Comment => ({
    commentId: createId(), attached: [], evidence: [], draft: null, reactions: [], taskId: null, state: 'done', problem: null, createdAt: now(), editedAt: null, ...given,
  });
  const mine = { kind: 'person', name: me, role: null } as const;
  const draftOf = ({ draft }: Comment) => {
    if (!draft) throw new CommentError('본문에 넣을 글이 없는 답입니다');
    return draft;
  };

  return {
    openThread({ uri, anchor, quote = '', text, attached = [] }) {
      const at = now();
      return { threadId: createId(), uri, anchor, quote, comments: [write({ author: mine, text: need(text), attached: [...attached] })], resolvedAt: null, createdAt: at, updatedAt: at };
    },
    reply: (thread, { text, attached = [] }) => touch(thread, { resolvedAt: null, comments: [...thread.comments, write({ author: mine, text: need(text), attached: [...attached] })] }),
    editComment: (thread, id, text) =>
      change(thread, id, ({ author }) => {
        if (author.kind !== 'person') throw new CommentError('에이전트가 쓴 글은 고칠 수 없습니다');
        return { text: need(text), editedAt: now() };
      }),
    removeComment(thread, id) {
      const at = thread.comments.findIndex((comment) => comment.commentId === id);
      if (at < 0) throw new CommentError('없는 댓글입니다');
      // 물음이 사라지면 답만 남아 무엇을 말하는지 알 수 없다
      if (at === 0) return null;
      return touch(thread, { comments: thread.comments.filter((_, index) => index !== at) });
    },
    setResolved: (thread, isResolved) => (isResolved === (thread.resolvedAt !== null) ? thread : touch(thread, { resolvedAt: isResolved ? now() : null })),
    toggleReaction: (thread, id, reaction) => change(thread, id, ({ reactions }) => ({ reactions: reactions.includes(reaction) ? reactions.filter((each) => each !== reaction) : [...reactions, reaction] })),

    startAnswer(thread, { name, role, taskId }) {
      const comment = write({ author: { kind: 'agent', name, role }, text: '', taskId, state: 'writing' });
      return { thread: touch(thread, { resolvedAt: null, comments: [...thread.comments, comment] }), id: comment.commentId };
    },
    finishAnswer: (thread, id, { text, draft, evidence = [] }) =>
      change(thread, id, () => ({ state: 'done', problem: null, text: text.trim(), evidence: [...evidence], draft: draft?.trim() ? { text: draft.trim(), state: 'waiting', replaced: null } : null })),
    failAnswer: (thread, id, problem) => change(thread, id, () => ({ state: 'failed', problem })),
    cutAnswers: (thread) =>
      thread.comments.some(({ state }) => state === 'writing')
        ? touch(thread, { comments: thread.comments.map((comment) => (comment.state === 'writing' ? { ...comment, state: 'failed', problem: '앱이 꺼져 끊겼습니다' } : comment)) })
        : thread,

    adoptDraft: (thread, id, replaced) =>
      change(
        // 한 자리에 둘을 넣을 수는 없다
        { ...thread, comments: thread.comments.map((comment) => (comment.draft?.state === 'adopted' ? { ...comment, draft: { ...comment.draft, state: 'waiting', replaced: null } } : comment)) },
        id,
        (comment) => ({ draft: { ...draftOf(comment), state: 'adopted', replaced } }),
      ),
    withdrawDraft: (thread, id, discard = false) => change(thread, id, (comment) => ({ draft: { ...draftOf(comment), state: discard ? 'discarded' : 'waiting', replaced: null } })),
  };
}

/** 본문에 들어가 있는 초안 */
export const adoptedOf = (thread: CommentThread): Comment | null => thread.comments.find(({ draft }) => draft?.state === 'adopted') ?? null;
export const isWriting = (thread: CommentThread): boolean => thread.comments.some(({ state }) => state === 'writing');

/** 본문의 차례대로. 자리를 못 찾은 것은 뒤에, 그 안에서는 먼저 단 것부터 */
export function sortThreads(threads: readonly CommentThread[], placeOf: (thread: CommentThread) => number | null): CommentThread[] {
  const places = new Map(threads.map((thread) => [thread.threadId, placeOf(thread) ?? Infinity]));
  return [...threads].sort((a, b) => {
    const [first, second] = [places.get(a.threadId)!, places.get(b.threadId)!];
    return first === second ? a.createdAt - b.createdAt : first - second;
  });
}
