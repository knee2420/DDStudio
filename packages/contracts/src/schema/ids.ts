// 번호. 만드는 쪽이 정해져 있다
import { z } from 'zod';

/** 대화 번호 */
export const ConversationId = z.string().min(1);
export type ConversationId = z.infer<typeof ConversationId>;

/** 작업 번호 */
export const TaskId = z.string().min(1);
export type TaskId = z.infer<typeof TaskId>;

/** 에이전트 번호 */
export const AgentId = z.string().min(1);
export type AgentId = z.infer<typeof AgentId>;

/** 부탁 하나의 번호 */
export const CallId = z.string().min(1);
export type CallId = z.infer<typeof CallId>;

/** 화면에 넘긴 부탁의 번호 */
export const RequestId = z.string().min(1);
export type RequestId = z.infer<typeof RequestId>;

/** 맡긴 일 번호 */
export const JobId = z.string().min(1);
export type JobId = z.infer<typeof JobId>;

/** 물음의 번호 */
export const AskId = z.string().min(1);
export type AskId = z.infer<typeof AskId>;

/** 사본 번호 */
export const SnapshotId = z.string().min(1);
export type SnapshotId = z.infer<typeof SnapshotId>;

/** 자료 번호 */
export const SourceId = z.string().min(1);
export type SourceId = z.infer<typeof SourceId>;

/** 글 조각 번호 */
export const PieceId = z.string().min(1);
export type PieceId = z.infer<typeof PieceId>;

/** 마킹 벌 번호 */
export const MarkSetId = z.string().min(1);
export type MarkSetId = z.infer<typeof MarkSetId>;

/** 표시 번호 */
export const MarkId = z.string().min(1);
export type MarkId = z.infer<typeof MarkId>;

/** 발췌 카드 번호 */
export const CardId = z.string().min(1);
export type CardId = z.infer<typeof CardId>;

/** 주장 번호 */
export const ClaimId = z.string().min(1);
export type ClaimId = z.infer<typeof ClaimId>;

/** 열람 번호 */
export const ViewingId = z.string().min(1);
export type ViewingId = z.infer<typeof ViewingId>;

/** 판정 번호 */
export const VerdictId = z.string().min(1);
export type VerdictId = z.infer<typeof VerdictId>;

/** 고치기 묶음 번호 */
export const BatchId = z.string().min(1);
export type BatchId = z.infer<typeof BatchId>;

/** 고친 곳 번호 */
export const HunkId = z.string().min(1);
export type HunkId = z.infer<typeof HunkId>;

/** 평가 번호 */
export const EvaluationId = z.string().min(1);
export type EvaluationId = z.infer<typeof EvaluationId>;

/** 그림 번호 */
export const ImageId = z.string().min(1);
export type ImageId = z.infer<typeof ImageId>;

/** 댓글 묶음 번호 */
export const ThreadId = z.string().min(1);
export type ThreadId = z.infer<typeof ThreadId>;

/** 댓글 하나의 번호 */
export const CommentId = z.string().min(1);
export type CommentId = z.infer<typeof CommentId>;

/** 서지 번호 */
export const CitationId = z.string().min(1);
export type CitationId = z.infer<typeof CitationId>;

/** 문서에 붙인 자료의 번호 */
export const DocumentSourceId = z.string().min(1);
export type DocumentSourceId = z.infer<typeof DocumentSourceId>;
