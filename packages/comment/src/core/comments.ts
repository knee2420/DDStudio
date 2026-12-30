import type { BaseComment, BaseThread, Comments, CommentsOptions } from '../contract/types';

/** 규칙에 맞지 않는 부탁. 화면에 그대로 보여도 되는 말이다 */
export class CommentError extends Error {
  override readonly name = 'CommentError';
}

const need = (text: string): string => {
  const trimmed = text.trim();
  if (trimmed === '') throw new CommentError('빈 댓글은 달 수 없습니다');
  return trimmed;
};

export function createComments<C extends BaseComment, T extends BaseThread<C>>({ createId, now, me, extra }: CommentsOptions<C>): Comments<C, T> {
  const touch = (thread: T, change: Partial<BaseThread<C>>): T => ({ ...thread, ...change, updatedAt: now() });
  const change = (thread: T, id: string, edit: (comment: C) => Partial<C>): T => {
    if (!thread.comments.some((comment) => comment.commentId === id)) throw new CommentError('없는 댓글입니다');
    return touch(thread, { comments: thread.comments.map((comment) => (comment.commentId === id ? { ...comment, ...edit(comment) } : comment)) });
  };
  // 꼭 있는 칸에 앱의 칸을 더하면 C가 된다. 앱의 칸이 꼭 있는 칸을 덮지는 못한다
  const write = (own: Partial<BaseComment> & Pick<BaseComment, 'author' | 'text'>, more: object): C =>
    ({ ...extra(), ...more, commentId: createId(), reactions: [], state: 'done', problem: null, createdAt: now(), editedAt: null, ...own }) as unknown as C;
  const mine = (given: { text: string }): C => write({ author: { kind: 'person', name: me, role: null }, text: need(given.text) }, given);

  return {
    openThread(place, first) {
      const at = now();
      return { ...place, threadId: createId(), comments: [mine(first)], resolvedAt: null, createdAt: at, updatedAt: at } as unknown as T;
    },
    reply: (thread, reply) => touch(thread, { resolvedAt: null, comments: [...thread.comments, mine(reply)] }),
    editComment: (thread, id, text) =>
      change(thread, id, ({ author }) => {
        if (author.kind !== 'person') throw new CommentError('에이전트가 쓴 글은 고칠 수 없습니다');
        return { text: need(text), editedAt: now() } as Partial<C>;
      }),
    removeComment(thread, id) {
      const at = thread.comments.findIndex((comment) => comment.commentId === id);
      if (at < 0) throw new CommentError('없는 댓글입니다');
      // 물음이 사라지면 답만 남아 무엇을 말하는지 알 수 없다
      if (at === 0) return null;
      return touch(thread, { comments: thread.comments.filter((_, index) => index !== at) });
    },
    setResolved: (thread, isResolved) => (isResolved === (thread.resolvedAt !== null) ? thread : touch(thread, { resolvedAt: isResolved ? now() : null })),
    toggleReaction: (thread, id, reaction) => change(thread, id, ({ reactions }) => ({ reactions: reactions.includes(reaction) ? reactions.filter((each) => each !== reaction) : [...reactions, reaction] }) as Partial<C>),

    startAnswer(thread, { name, role, ...more }) {
      const comment = write({ author: { kind: 'agent', name, role }, text: '', state: 'writing' }, more);
      return { thread: touch(thread, { resolvedAt: null, comments: [...thread.comments, comment] }), id: comment.commentId };
    },
    finishAnswer: (thread, id, { text, ...more }) => change(thread, id, () => ({ ...more, state: 'done', problem: null, text: text.trim() }) as unknown as Partial<C>),
    failAnswer: (thread, id, problem) => change(thread, id, () => ({ state: 'failed', problem }) as Partial<C>),
    cutAnswers: (thread, problem) =>
      isWriting(thread) ? touch(thread, { comments: thread.comments.map((comment) => (comment.state === 'writing' ? { ...comment, state: 'failed', problem } : comment)) }) : thread,

    changeExtra: (thread, id, edit) => change(thread, id, (comment) => edit(comment) as Partial<C>),
  };
}

export const isWriting = (thread: BaseThread): boolean => thread.comments.some(({ state }) => state === 'writing');

/** 본문의 차례대로. 자리를 못 찾은 것은 뒤에, 그 안에서는 먼저 단 것부터 */
export function sortThreads<T extends BaseThread>(threads: readonly T[], placeOf: (thread: T) => number | null): T[] {
  const places = new Map(threads.map((thread) => [thread.threadId, placeOf(thread) ?? Infinity]));
  return [...threads].sort((a, b) => {
    const [first, second] = [places.get(a.threadId)!, places.get(b.threadId)!];
    return first === second ? a.createdAt - b.createdAt : first - second;
  });
}
