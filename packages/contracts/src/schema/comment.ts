// 문서에 다는 댓글
import { z } from 'zod';
import { CommentId, SourceId, TaskId, ThreadId } from './ids';
import { Anchor, Uri } from './places';

/** 함께 보라고 붙인 것, 또는 답의 근거 */
export const CommentMaterial = z.object({
  /** 사람에게 보일 이름 */
  title: z.string().min(1),
  /** 옮겨 적은 글 */
  quote: z.string().default(''),
  /** 「3쪽」, 「김하나, 2024」처럼 덧붙일 말 */
  detail: z.string().default(''),
  /** 작업 폴더의 파일이면 */
  uri: Uri.nullable().default(null),
  /** 자료로 등록된 것이면 */
  sourceId: SourceId.nullable().default(null),
  /** 웹이면 */
  url: z.string().nullable().default(null),
  /** 그 안의 자리. 없으면 전체 */
  anchor: Anchor.nullable().default(null),
});
export type CommentMaterial = z.infer<typeof CommentMaterial>;

/** 누가 썼는지 */
export const CommentAuthor = z.object({
  /** 사람인지 에이전트인지 */
  kind: z.enum(['person', 'agent']),
  /** 보일 이름 */
  name: z.string().min(1),
  /** 에이전트의 역할. 부를 때 쓴 이름과 같다 */
  role: z.string().nullable().default(null),
});
export type CommentAuthor = z.infer<typeof CommentAuthor>;

/** 본문에 넣을 수 있는 글 */
export const CommentDraft = z.object({
  /** 넣을 글. Markdown */
  text: z.string().min(1),
  /** 넣었는지 */
  state: z.enum(['waiting', 'adopted', 'discarded']).default('waiting'),
  /** 넣을 때 그 자리에 있던 글. 되돌릴 때 쓴다 */
  replaced: z.string().nullable().default(null),
});
export type CommentDraft = z.infer<typeof CommentDraft>;

/** 댓글 하나 */
export const Comment = z.object({
  /** 번호 */
  commentId: CommentId,
  /** 쓴 쪽 */
  author: CommentAuthor,
  /** 글 */
  text: z.string(),
  /** 물을 때 붙인 자료 */
  attached: z.array(CommentMaterial).default([]),
  /** 답의 근거 */
  evidence: z.array(CommentMaterial).default([]),
  /** 본문에 넣을 글. 없으면 말뿐이다 */
  draft: CommentDraft.nullable().default(null),
  /** 누른 표시 */
  reactions: z.array(z.string()).default([]),
  /** 에이전트가 쓴 것이면 어느 일에서 */
  taskId: TaskId.nullable().default(null),
  /** 쓰는 중인지, 끝까지 쓰지 못했는지 */
  state: z.enum(['writing', 'done', 'failed']).default('done'),
  /** 못 쓴 까닭 */
  problem: z.string().nullable().default(null),
  /** 쓴 시각 */
  createdAt: z.number(),
  /** 고친 시각 */
  editedAt: z.number().nullable().default(null),
});
export type Comment = z.infer<typeof Comment>;

/** 한 자리에 달린 댓글들 */
export const CommentThread = z.object({
  /** 번호 */
  threadId: ThreadId,
  /** 어느 문서에 */
  uri: Uri,
  /** 어디에. 없으면 문서 전체 */
  anchor: Anchor.nullable().default(null),
  /** 달 때 그 자리에 있던 글. 자리를 잃어도 무엇에 단 것인지 안다 */
  quote: z.string().default(''),
  /** 오래된 것이 앞 */
  comments: z.array(Comment).min(1),
  /** 마무리한 시각. 아직이면 없음 */
  resolvedAt: z.number().nullable().default(null),
  /** 단 시각 */
  createdAt: z.number(),
  /** 마지막으로 바뀐 시각 */
  updatedAt: z.number(),
});
export type CommentThread = z.infer<typeof CommentThread>;
