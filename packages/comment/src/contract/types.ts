/** 댓글 하나에 꼭 있는 칸. 붙인 자료나 초안 같은 것은 앱이 칸을 더한다 */
export interface BaseComment {
  commentId: string;
  /** role은 에이전트가 맡은 일. 사람이면 null */
  author: { kind: 'person' | 'agent'; name: string; role: string | null };
  text: string;
  /** 누른 표시 */
  reactions: string[];
  /** 쓰는 중인지, 끝까지 쓰지 못했는지 */
  state: 'writing' | 'done' | 'failed';
  /** 못 쓴 까닭 */
  problem: string | null;
  createdAt: number;
  editedAt: number | null;
}
/** 댓글 묶음에 꼭 있는 칸. 어디에 달았는지는 앱이 칸을 더한다 */
export interface BaseThread<C extends BaseComment = BaseComment> {
  threadId: string;
  /** 오래된 것이 앞 */
  comments: C[];
  /** 마무리한 시각. 아직이면 null */
  resolvedAt: number | null;
  createdAt: number;
  updatedAt: number;
}
/** 앱이 더한 칸. 패키지는 뜻을 모르고 그대로 들고 다닌다 */
export type CommentExtra<C extends BaseComment> = Omit<C, keyof BaseComment>;
export type ThreadExtra<T extends BaseThread> = Omit<T, keyof BaseThread>;

export interface CommentsOptions<C extends BaseComment> {
  createId(): string;
  now(): number;
  /** 사람의 이름 */
  me: string;
  /** 앱이 더한 칸의 처음 값 */
  extra(): CommentExtra<C>;
}

export type NewComment<C extends BaseComment> = { text: string } & Partial<CommentExtra<C>>;
export type NewAnswer<C extends BaseComment> = { name: string; role: string } & Partial<CommentExtra<C>>;

/** 모두 바뀐 새 값을 돌려준다. 받은 것은 고치지 않는다 */
export interface Comments<C extends BaseComment, T extends BaseThread<C>> {
  /** place는 앱이 더한 묶음의 칸 */
  openThread(place: ThreadExtra<T>, first: NewComment<C>): T;
  reply(thread: T, reply: NewComment<C>): T;
  editComment(thread: T, id: string, text: string): T;
  /** 묶음에 남는 것이 없으면 null */
  removeComment(thread: T, id: string): T | null;
  setResolved(thread: T, isResolved: boolean): T;
  toggleReaction(thread: T, id: string, reaction: string): T;

  /** 에이전트가 답을 쓰기 시작했다 */
  startAnswer(thread: T, answer: NewAnswer<C>): { thread: T; id: string };
  finishAnswer(thread: T, id: string, result: NewComment<C>): T;
  failAnswer(thread: T, id: string, problem: string): T;
  /** 끝나지 않은 답을 모두 못 쓴 것으로 바꾼다. 없으면 받은 것 그대로 */
  cutAnswers(thread: T, problem: string): T;

  /** 앱이 더한 칸을 고친다 */
  changeExtra(thread: T, id: string, edit: (comment: C) => Partial<CommentExtra<C>>): T;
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
