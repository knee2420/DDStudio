// 자료, 마킹, 근거
import { z } from 'zod';
import { Field, MarkShape } from './activity';
import { AgentId, CardId, ClaimId, ImageId, MarkId, MarkSetId, PieceId, SourceId, TaskId, VerdictId, ViewingId } from './ids';
import { Anchor, Ref, Target, Uri } from './places';

/** 자료 하나 */
export const SourceInfo = z.object({
  /** 번호 */
  sourceId: SourceId,
  /** 지금 있는 곳. 없어졌으면 없음 */
  uri: Uri.nullable().default(null),
  /** 이름 */
  title: z.string(),
  /** 진짜 형식. 등록해서 늘린다 */
  format: z.string(),
  /** 쪽 수. 쪽이 없으면 시트나 제목을 쪽처럼 센다 */
  pages: z.number(),
  /** 아직 모름, 뜯는 중, 일부만 됨, 됨, 못 엶 */
  status: z.enum(['unknown', 'reading', 'partial', 'ready', 'failed']),
  /** 된 쪽 */
  pagesRead: z.number(),
  /** 못 읽은 쪽 */
  pagesFailed: z.number(),
  /** 남아 있는 마킹 벌의 수 */
  markSets: z.number(),
  /** 웹이면 가져온 시각 */
  fetchedAt: z.number().nullable().default(null),
});
export type SourceInfo = z.infer<typeof SourceInfo>;

/** 뼈대의 한 줄 */
export const OutlineItem = z.object({
  /** 제목 */
  title: z.string(),
  /** 깊이 */
  depth: z.number(),
  /** 쪽 */
  page: z.number().nullable().default(null),
  /** 원래 있던 제목인지, 만든 것인지 */
  made: z.boolean(),
});
export type OutlineItem = z.infer<typeof OutlineItem>;

/** 자료가 무엇인지 적은 카드 */
export const SourceCard = z.object({
  /** 어느 자료 */
  sourceId: SourceId,
  /** 정체 */
  what: z.string(),
  /** 만든 이 */
  author: z.string(),
  /** 때 */
  date: z.string(),
  /** 뼈대 */
  outline: z.array(OutlineItem),
  /** 표 12, 차트 5처럼 든 것의 수 */
  contains: z.record(z.string(), z.number()),
  /** 정체가 확실한지 */
  sure: z.enum(['sure', 'guess', 'unknown']),
  /** 조심할 것. 인식한 글, 만든 목차, 못 읽은 쪽 */
  cautions: z.array(z.string()),
});
export type SourceCard = z.infer<typeof SourceCard>;

/** 글 조각 하나 */
export const Piece = z.object({
  /** 번호 */
  pieceId: PieceId,
  /** 어느 자료 */
  sourceId: SourceId,
  /** 문장, 표의 칸, 그림, 제목, 모름 */
  kind: z.enum(['sentence', 'cell', 'figure', 'heading', 'unknown']),
  /** 글. 그림이면 한 줄 설명 */
  text: z.string(),
  /** 자리. 자료마다 적는 법이 다르다 */
  anchor: Anchor,
  /** 원래 있던 글, 인식한 글, 에이전트가 읽은 글, 사람이 고친 글 */
  by: z.enum(['file', 'ocr', 'agent', 'user']),
  /** 확실한 정도. 0에서 1 */
  sure: z.number(),
});
export type Piece = z.infer<typeof Piece>;

/** 자료에서 찾은 자리 */
export const SourceHit = z.object({
  /** 자료와 자리 */
  target: Target,
  /** 어느 제목 아래인지 */
  heading: z.string().nullable().default(null),
  /** 앞뒤 글 */
  before: z.string(),
  text: z.string(),
  after: z.string(),
  /** 왜 걸렸는지. 낱말, 뜻, 뼈대 */
  why: z.string(),
});
export type SourceHit = z.infer<typeof SourceHit>;

/** 연 원문 */
export const SourceText = z.object({
  /** 열람 번호 */
  viewingId: ViewingId,
  /** 어느 자료 */
  sourceId: SourceId,
  /** 글 조각들 */
  pieces: z.array(Piece),
  /** 표와 스캔한 쪽의 그림 */
  imageIds: z.array(ImageId),
  /** 이어 읽을 자리 */
  next: z.string().nullable().default(null),
});
export type SourceText = z.infer<typeof SourceText>;

/** 이름표 하나 */
export const MarkLabel = z.object({
  /** 번호 */
  id: z.string(),
  /** 이름 */
  name: z.string(),
  /** 한 줄 뜻 */
  meaning: z.string(),
  /** 모양 */
  shape: MarkShape,
  /** 색의 느낌 */
  tone: z.enum(['info', 'success', 'warning', 'danger', 'muted']),
  /** 함께 적을 값의 이름 */
  fields: z.array(z.string()),
});
export type MarkLabel = z.infer<typeof MarkLabel>;

/** 마킹 한 벌 */
export const MarkSet = z.object({
  /** 번호 */
  markSetId: MarkSetId,
  /** 어느 일에서 만들었는지 */
  taskId: TaskId,
  /** 어떤 요청이었는지 */
  request: z.string(),
  /** 이 요청의 이름표 */
  labels: z.array(MarkLabel),
  /** 읽을 자료 */
  sourceIds: z.array(SourceId),
  /** 어디까지 읽었는지 */
  readPages: z.record(z.string(), z.array(z.number())),
});
export type MarkSet = z.infer<typeof MarkSet>;

/** 저장되는 마킹 */
export const Mark = z.object({
  /** 번호 */
  markId: MarkId,
  /** 어느 벌인지 */
  markSetId: MarkSetId,
  /** 어느 자료 */
  sourceId: SourceId,
  /** 짚은 글 조각 */
  pieceIds: z.array(PieceId),
  /** 이름표 */
  labelId: z.string(),
  /** 자리. workbench 본체가 채운다 */
  anchor: Anchor,
  /** 그 자리의 글. workbench 본체가 채운다 */
  quote: z.string(),
  /** 표나 스캔이면 그 자리의 그림 */
  imageId: ImageId.nullable().default(null),
  /** 왜 짚었는지 */
  reason: z.string(),
  /** 이름표가 정한 값 */
  fields: z.array(Field),
  /** 꼭 필요함, 곁들임, 쓰지 않음 */
  weight: z.enum(['key', 'side', 'unused']).nullable().default(null),
  /** 자리 맞음, 글이 바뀜, 자리 잃음 */
  state: z.enum(['placed', 'changed', 'lost']),
  /** 누가. 사람이면 없음 */
  agentId: AgentId.nullable().default(null),
});
export type Mark = z.infer<typeof Mark>;

/** 둘 사이의 관계 */
export const Link = z.object({
  /** 번호 */
  linkId: z.string(),
  /** 이어진 둘 */
  from: Ref,
  to: Ref,
  /** 근거, 어긋남, 옮긴 말, 고침, 조건, 반대. 등록해서 늘린다 */
  relation: z.string(),
  /** 덧붙일 말 */
  note: z.string().nullable().default(null),
  /** 한쪽이 없어졌으면 끊김 */
  state: z.enum(['ok', 'broken']),
});
export type Link = z.infer<typeof Link>;

/** 발췌 카드 */
export const ExcerptCard = z.object({
  /** 번호 */
  cardId: CardId,
  /** 어느 자료 */
  sourceId: SourceId,
  /** 묶은 마킹. 하나도 없으면 만들 수 없다 */
  markIds: z.array(MarkId),
  /** 마킹한 글 그대로. workbench 본체가 채운다 */
  quotes: z.array(z.string()),
  /** 해, 범위, 단위 */
  conditions: z.array(Field),
  /** 에이전트가 적은 한 줄 뜻 */
  meaning: z.string(),
  /** 쓰인 주장 */
  claimIds: z.array(ClaimId),
});
export type ExcerptCard = z.infer<typeof ExcerptCard>;

/** 주장 하나 */
export const Claim = z.object({
  /** 번호 */
  claimId: ClaimId,
  /** 어느 일에서 나눴는지 */
  taskId: TaskId,
  /** 내 문장의 어디인지 */
  target: Target,
  /** 나눌 때 그 자리의 글. workbench 본체가 채운다. 지금 글과 다르면 「다시 확인 필요」다 */
  quote: z.string().default(''),
  /** 홀로 읽어도 뜻이 통하게 적은 말 */
  text: z.string(),
  /** 근거가 필요한지 */
  needs: z.boolean(),
  /** 까닭. 숫자, 사실, 의견 */
  why: z.string(),
  /** 채워야 할 빈칸 */
  blanks: z.array(Field),
  /** 무엇이 나오면 틀린 말인지 */
  falseIf: z.string().nullable().default(null),
  /** 아직, 판정함, 판정 못 함 */
  state: z.enum(['open', 'judged', 'given_up']),
});
export type Claim = z.infer<typeof Claim>;

/** 견준 항목 하나 */
export const Comparison = z.object({
  /** 언제, 어디서, 무엇을 잰 것, 숫자와 단위, 말의 세기 */
  name: z.string(),
  /** 주장의 말 */
  claimSays: z.string(),
  /** 원문의 말. 없으면 「원문에 없음」 */
  sourceSays: z.string().nullable().default(null),
  /** 같은지 */
  same: z.boolean(),
  /** 숫자가 다르게 적혔으면 어떻게 셈했는지 */
  how: z.string().nullable().default(null),
});
export type Comparison = z.infer<typeof Comparison>;

/** 판정 하나 */
export const Verdict = z.object({
  /** 번호 */
  verdictId: VerdictId,
  /** 어느 주장 */
  claimId: ClaimId,
  /** 뒷받침됨, 일부만 맞음, 반대됨, 자료끼리 다름, 못 찾음, 원문 못 봄 */
  result: z.enum(['supported', 'partial', 'opposed', 'conflicting', 'not_found', 'not_viewed']),
  /** 연 원문 */
  viewingIds: z.array(ViewingId),
  /** 짚은 근거 */
  markIds: z.array(MarkId),
  /** 항목마다 견준 것 */
  comparisons: z.array(Comparison),
  /** 한 줄 까닭 */
  reason: z.string(),
  /** 누가 판정했는지 */
  agentId: AgentId,
  /** 다른 눈으로 다시 본 것이면 앞의 판정 */
  secondOf: VerdictId.nullable().default(null),
});
export type Verdict = z.infer<typeof Verdict>;
