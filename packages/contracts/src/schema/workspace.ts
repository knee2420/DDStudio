// 폴더, 파일, 대화
import { z } from 'zod';
import { ConversationId, PieceId, SourceId, TaskId } from './ids';
import { Uri } from './places';

/** 작업 폴더 */
export const WorkspaceInfo = z.object({
  /** 번호 */
  id: z.string(),
  /** 이름 */
  name: z.string(),
});
export type WorkspaceInfo = z.infer<typeof WorkspaceInfo>;

/** 폴더 안의 하나 */
export const FileEntry = z.object({
  /** 주소 */
  uri: Uri,
  /** 이름 */
  name: z.string(),
  /** 파일인지 폴더인지 */
  kind: z.enum(['file', 'directory']),
});
export type FileEntry = z.infer<typeof FileEntry>;

/** 바뀐 파일 하나 */
export const FileChange = z.object({
  /** 주소 */
  uri: Uri,
  /** 이름이 바뀌었으면 옛 주소 */
  oldUri: Uri.nullable().default(null),
  /** 무엇이 일어났는지 */
  kind: z.enum(['added', 'changed', 'deleted', 'moved']),
});
export type FileChange = z.infer<typeof FileChange>;

/** 대화의 한 마디 */
export const ConversationMessage = z.object({
  /** 번호 */
  id: z.string(),
  /** 누구의 말인지 */
  role: z.enum(['user', 'assistant']),
  /** 어느 일의 것인지 */
  taskId: TaskId.nullable().default(null),
  /** 글, 붙인 것, 줄의 번호 */
  parts: z.array(z.record(z.string(), z.unknown())),
  /** 시각 */
  at: z.number(),
});
export type ConversationMessage = z.infer<typeof ConversationMessage>;

/** 세션의 종류 */
export const SessionKind = z.enum(['chat', 'subagent', 'inline', 'background']);
export type SessionKind = z.infer<typeof SessionKind>;

/** 대화 하나 */
export const ConversationInfo = z.object({
  /** 번호 */
  conversationId: ConversationId,
  /** 제목 */
  title: z.string(),
  /** 마지막에 바뀐 때 */
  updatedAt: z.number(),
  /** 소유자 계정 */
  ownerId: z.string(),
  /** 세션 종류 */
  kind: SessionKind.default('chat'),
  /** 부모 세션 번호 (최상위면 '') */
  parentSessionId: z.string().default(''),
  /** 문서 종속 세션(인라인 AI 등)의 대상 문서 주소 (없으면 '') */
  targetUri: z.string().default(''),
  /** 보관 여부 */
  archived: z.boolean().default(false),
  /** 상단 고정 여부 */
  pinned: z.boolean().default(false),
  /** 미확인 새 응답 여부 */
  unread: z.boolean().default(false),
  /** 확장 메타(서브 에이전트 역할, 향후 분기 원점 등) */
  metadata: z.record(z.string(), z.unknown()).default({}),
});
export type ConversationInfo = z.infer<typeof ConversationInfo>;

/** 사람이 바로잡은 것 */
export const UserFix = z.object({
  /** 어느 자료 */
  sourceId: SourceId,
  /** 글, 정체, 뼈대, 나눈 곳 */
  kind: z.enum(['text', 'identity', 'outline', 'split']),
  /** 글이면 어느 조각 */
  pieceId: PieceId.nullable().default(null),
  /** 바로잡은 값 */
  value: z.string(),
  /** 뼈대나 나눈 곳이면 어느 쪽 */
  page: z.number().nullable().default(null),
});
export type UserFix = z.infer<typeof UserFix>;
