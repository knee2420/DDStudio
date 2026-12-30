// 문서를 읽고 고치기
import { z } from 'zod';
import { ErrorShape } from './errors';
import { AgentId, BatchId, ClaimId, HunkId, ImageId, MarkId, RequestId, SnapshotId, TaskId } from './ids';
import { Ref, Target, Uri, Version } from './places';

/** 맡길 사본 */
export const SnapshotInput = z.object({
  /** 문서 */
  uri: Uri,
  /** 저장하지 않은 글까지 담은 지금의 글 */
  content: z.string(),
  /** 디스크에서 읽은 때의 버전. 새 문서면 없음 */
  version: Version.nullable().default(null),
  /** 화면이 쓰는 블록 번호를 문서의 차례대로 */
  nodeIds: z.array(z.string()),
  /** 문서의 너비. 고친 모습을 찍을 때 쓴다 */
  width: z.number(),
});
export type SnapshotInput = z.infer<typeof SnapshotInput>;

/** 고정한 모습 하나 */
export const Snapshot = z.object({
  /** 번호 */
  snapshotId: SnapshotId,
  /** 어느 일의 것인지. 웹 사본처럼 남기는 것이면 없음 */
  taskId: TaskId.nullable().default(null),
  /** 원래 주소 */
  uri: Uri,
  /** 그때의 버전 */
  version: Version.nullable().default(null),
  /** 고정한 시각 */
  createdAt: z.number(),
});
export type Snapshot = z.infer<typeof Snapshot>;

/** 블록이나 줄 하나 */
export const DocumentBlock = z.object({
  /** 번호 */
  nodeId: z.string(),
  /** 종류. 문단, 제목, 표, 콜아웃, 줄 */
  type: z.string(),
  /** 무엇 안에 들었는지 */
  parentId: z.string().nullable().default(null),
  /** 옵션 */
  options: z.record(z.string(), z.unknown()),
  /** 글 */
  text: z.string(),
  /** 접힌 탭 안이면 아니요 */
  inView: z.boolean(),
});
export type DocumentBlock = z.infer<typeof DocumentBlock>;

/** 읽은 문서 */
export const DocumentContent = z.object({
  /** 문서 */
  uri: Uri,
  /** 읽은 사본 */
  snapshotId: SnapshotId,
  /** 읽은 때의 버전 */
  version: Version,
  /** 블록들 */
  blocks: z.array(DocumentBlock),
  /** 이어 읽을 자리. 다 읽었으면 없음 */
  next: z.string().nullable().default(null),
});
export type DocumentContent = z.infer<typeof DocumentContent>;

/** 읽은 문서 원문 (내용 파악 전용 — 블록 래퍼 없이 원문 그대로) */
export const DocumentText = z.object({
  /** 문서 */
  uri: Uri,
  /** 읽은 사본 */
  snapshotId: SnapshotId,
  /** 읽은 때의 버전 */
  version: Version,
  /** 문서 원문 (target 지정 시 해당 구간만) */
  text: z.string(),
  /** 이어 읽을 자리. 다 읽었으면 없음 */
  next: z.string().nullable().default(null),
});
export type DocumentText = z.infer<typeof DocumentText>;

/** 구조·편집용 블록 요약. 기본값(parentId=null, options={}, inView=true)은 생략한다 */
export const CompactDocumentBlock = z.object({
  nodeId: z.string(),
  type: z.string(),
  parentId: z.string().optional(),
  options: z.record(z.string(), z.unknown()).optional(),
  text: z.string().optional(),
  inView: z.boolean().optional(),
});
export type CompactDocumentBlock = z.infer<typeof CompactDocumentBlock>;

/** 블록 구조 정밀 조회 결과 */
export const BlockInspection = z.object({
  /** 문서 */
  uri: Uri,
  /** 읽은 사본 */
  snapshotId: SnapshotId,
  /** 읽은 때의 버전 */
  version: Version,
  /** 문서 전체 블록 수 */
  totalBlocks: z.number(),
  /** 조건에 맞는 블록들 */
  blocks: z.array(CompactDocumentBlock),
  /** 이어 읽을 자리. 다 읽었으면 없음 */
  next: z.string().nullable().default(null),
});
export type BlockInspection = z.infer<typeof BlockInspection>;

/** 찾은 자리 하나 */
export const FindHit = z.object({
  /** 번호 */
  hitId: z.string(),
  /** 어느 블록의 어디인지 */
  target: Target,
  /** 블록의 종류. 문단, 표, 코드, 링크, 속성 */
  nodeType: z.string(),
  /** 앞의 글 */
  before: z.string(),
  /** 찾은 글 */
  text: z.string(),
  /** 뒤의 글 */
  after: z.string(),
  /** 그 블록에서 몇 번째인지 */
  nth: z.number(),
  /** 바꿀 곳, 건너뜀, 애매함 */
  group: z.enum(['change', 'skip', 'unsure']),
  /** 건너뛰거나 애매한 까닭 */
  reason: z.string().nullable().default(null),
  /** 조사까지 맞춘 새 글. 「고객은」이면 「사용자는」 */
  replacement: z.string().nullable().default(null),
});
export type FindHit = z.infer<typeof FindHit>;

/** 표 셀 정렬 */
export const TableCellAlign = z.enum(['left', 'center', 'right']).nullable();
export type TableCellAlign = z.infer<typeof TableCellAlign>;

/** 표 구조 변경 하나 */
export const TableChange = z.discriminatedUnion('action', [
  z.object({ action: z.literal('setCell'), row: z.int().nonnegative(), col: z.int().nonnegative(), content: z.string() }),
  z.object({ action: z.literal('addRow'), at: z.int().nonnegative().optional(), cells: z.array(z.string()).optional() }),
  z.object({ action: z.literal('deleteRow'), row: z.int().nonnegative() }),
  z.object({ action: z.literal('addColumn'), at: z.int().nonnegative().optional(), header: z.string().optional(), cells: z.array(z.string()).optional() }),
  z.object({ action: z.literal('deleteColumn'), col: z.int().nonnegative() }),
  z.object({ action: z.literal('mergeCells'), fromRow: z.int().nonnegative(), fromCol: z.int().nonnegative(), toRow: z.int().nonnegative(), toCol: z.int().nonnegative() }),
  z.object({ action: z.literal('splitCell'), row: z.int().nonnegative(), col: z.int().nonnegative() }),
  z.object({ action: z.literal('setCellStyle'), row: z.int().nonnegative(), col: z.int().nonnegative(), align: TableCellAlign.optional(), backgroundColor: z.string().nullable().optional() }),
  z.object({ action: z.literal('setHeader'), headerRows: z.int().nonnegative().optional(), headerCols: z.int().nonnegative().optional() }),
]);
export type TableChange = z.infer<typeof TableChange>;

/** 할 일 하나 */
export const EditOperation = z.discriminatedUnion('op', [
  /** 블록 안의 글만 바꾼다. nth는 그 블록에서 몇 번째인지(1부터) */
  z.object({ op: z.literal('replaceText'), nodeId: z.string().min(1), find: z.string().min(1), replace: z.string(), nth: z.int().positive().default(1) }),
  /** 그 블록 다음에 넣는다. 빈 글이면 문서의 맨 앞 */
  z.object({ op: z.literal('insert'), after: z.string(), content: z.string().min(1) }),
  /** from부터 to까지를 새 내용으로 */
  z.object({ op: z.literal('replace'), from: z.string().min(1), to: z.string().min(1), content: z.string() }),
  z.object({ op: z.literal('move'), from: z.string().min(1), to: z.string().min(1), after: z.string() }),
  z.object({ op: z.literal('delete'), from: z.string().min(1), to: z.string().min(1) }),
  /** 그 글 뒤에 각주를 단다. 본문은 그대로 */
  z.object({
    op: z.literal('addFootnote'),
    nodeId: z.string().min(1),
    afterText: z.string().min(1),
    nth: z.int().positive().default(1),
    note: z.string().min(1),
    claimId: ClaimId.nullable().default(null),
    markIds: z.array(MarkId).default([]),
  }),
  /** 표의 셀·행·열·병합·정렬·배경색·헤더를 구조 단위로 고친다 */
  z.object({ op: z.literal('editTable'), nodeId: z.string().min(1), changes: z.array(TableChange).min(1) }),
  /** 문서 속성. value가 null이면 속성을 지운다 */
  z.object({ op: z.literal('setProperty'), name: z.string().min(1), value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()]) }),
  /** 아웃라인의 완료 표시 */
  z.object({ op: z.literal('setDone'), nodeId: z.string().min(1), done: z.boolean() }),
]);
export type EditOperation = z.infer<typeof EditOperation>;

/** 고치기 묶음 하나 */
export const EditRequest = z.object({
  /** 답이 돌아올 번호 */
  requestId: RequestId,
  /** 어느 일의 것인지 */
  taskId: TaskId,
  /** 누가 고치는지 */
  agentId: AgentId,
  /** 되돌리기의 크기 */
  batchId: BatchId,
  /** 문서 */
  uri: Uri,
  /** 어느 사본을 보고 고쳤는지 */
  snapshotId: SnapshotId,
  /** 모양만, 글도 */
  mode: z.enum(['format', 'text']),
  /** 바꿔 넣을지, 제안으로만 붙일지 */
  as: z.enum(['edit', 'suggestion']),
  /** 까닭 */
  reason: z.string(),
  /** 할 일들 */
  operations: z.array(EditOperation),
});
export type EditRequest = z.infer<typeof EditRequest>;

/** 고친 곳 하나 */
export const Hunk = z.object({
  /** 번호 */
  hunkId: HunkId,
  /** 어느 묶음인지 */
  batchId: BatchId,
  /** 어느 일에서 고쳤는지 */
  taskId: TaskId,
  /** 같은 곳을 먼저 고친 다른 일들. 정하면 이 일들에도 남는다 */
  alsoBy: z.array(TaskId).default([]),
  /** 어디인지 */
  target: Target,
  /** 묶음별 승인에 쓰는 이름. 「본문」, 「표」 */
  group: z.string().nullable().default(null),
  /** 고치기 전 글 */
  before: z.string(),
  /** 새 글 */
  after: z.string(),
  /** 바꿔 넣었는지, 제안인지 */
  as: z.enum(['edit', 'suggestion']),
  /** 각주면 그 주장과 마킹. 승인할 때 이것으로 잇는다 */
  refs: z.array(Ref),
  /** 승인 대기, 승인, 거절 */
  status: z.enum(['waiting', 'kept', 'reverted']),
  /** 까닭 */
  reason: z.string(),
});
export type Hunk = z.infer<typeof Hunk>;

/** 고친 결과 */
export const EditResult = z.object({
  /** 어느 부탁의 답인지 */
  requestId: RequestId,
  /** 고친 곳. 새 번호가 들어 있다 */
  hunks: z.array(Hunk),
  /** 사람이 먼저 고쳐서 제안으로 돌린 수 */
  suggested: z.number(),
  /** 안 됐으면 */
  error: ErrorShape.nullable().default(null),
});
export type EditResult = z.infer<typeof EditResult>;

/** 문서 하나의 승인 대기 */
export const ReviewFile = z.object({
  /** 문서 */
  uri: Uri,
  /** 고치기 전 파일의 버전 */
  version: Version.nullable().default(null),
  /** 고치기 전 글 전체 */
  before: z.string(),
  /** 임시로 바꾼 글 전체 */
  after: z.string(),
  /** 고친 곳들 */
  hunks: z.array(Hunk),
  /** 건너뛴 곳과 까닭 */
  skipped: z.array(FindHit),
});
export type ReviewFile = z.infer<typeof ReviewFile>;

/** 사람이 정한 것 */
export const ReviewSummary = z.object({
  /** 문서 */
  uri: Uri,
  /** 승인한 수 */
  kept: z.number(),
  /** 거절한 수 */
  reverted: z.number(),
  /** 거절한 글. 같은 실수를 되풀이하지 않게 한다 */
  revertedTexts: z.array(z.string()),
});
export type ReviewSummary = z.infer<typeof ReviewSummary>;

/** 찍은 모습 */
export const Shot = z.object({
  /** 그림 */
  imageId: ImageId,
  /** 크기 */
  width: z.number(),
  height: z.number(),
  /** 무엇을 찍었는지 */
  target: Target,
});
export type Shot = z.infer<typeof Shot>;

/** 안내서의 한 항목 */
export const GuideItem = z.object({
  /** 블록이나 줄의 종류 */
  name: z.string(),
  /** 파일에 쓰는 표기 */
  notation: z.string(),
  /** 옵션과 고를 수 있는 값 */
  options: z.record(z.string(), z.unknown()),
  /** 언제 쓰고 언제 쓰지 않는지 */
  use: z.string(),
  avoid: z.string(),
});
export type GuideItem = z.infer<typeof GuideItem>;
