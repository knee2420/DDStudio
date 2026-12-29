import { OutlineItem, SourceCard, SourceInfo, TaskId, type AgentId, type JobInfo, type Piece, type PieceId, type Ref, type SourceId, type Target, type UserFix, type Uri, type ViewingId } from 'contracts';
import { z } from 'zod';
import type { Event } from '../../../../base/common/event';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import type { JobOwner } from '../../../../platform/jobs/common/jobs';

/** 자료 하나에 대해 본체가 적어 두는 것 */
export const SourceRecord = z.object({
  info: SourceInfo,
  card: SourceCard.nullable(),
  /** 내용의 지문. 이름이 바뀌거나 옮겨져도 같은 자료임을 안다 */
  hash: z.string(),
  version: z.string(),
  /** 작업 폴더 밖의 것이면 사본의 이름 */
  copy: z.string().nullable(),
  /** 웹이면 주소 */
  url: z.string().nullable(),
  author: z.string().nullable(),
  outline: z.array(OutlineItem),
  /** 한 파일을 나눈 것이면 어느 파일의 어느 쪽인지. 쪽 번호는 파일의 것 그대로 */
  range: z.object({ parentId: z.string(), from: z.int(), to: z.int() }).nullable(),
  readPages: z.array(z.int()),
  failedPages: z.array(z.object({ page: z.int(), reason: z.string() })),
  /** 고쳐 적은 글. 원문이 그대로일 때만 쓴다 */
  fixes: z.record(z.string(), z.object({ original: z.string(), text: z.string(), by: z.enum(['agent', 'user']) })),
  /** 어느 일이 가져왔는지. 사람이 들였거나 작업 폴더의 것이면 없음 */
  taskId: TaskId.nullable(),
  /** 본보기로 볼 때 정리한 것 */
  reference: z.object({ follow: z.array(z.string()), drop: z.array(z.string()), unknown: z.array(z.string()) }).nullable(),
  addedAt: z.number(),
});
export type SourceRecord = z.infer<typeof SourceRecord>;

/** 누가 언제 어느 쪽을 열었는지. 판정은 이 기록이 있어야 받는다 */
export const Viewing = z.object({ viewingId: z.string(), taskId: z.string(), agentId: z.string(), sourceId: z.string(), pages: z.array(z.int()), pieceIds: z.array(z.string()), at: z.number() });
export type Viewing = z.infer<typeof Viewing>;

export type ReadMethod = 'text' | 'ocr';

export const ISourceHostService = createServiceIdentifier<ISourceHostService>('sourceHostService');
export interface ISourceHostService {
  /** 조각의 글이나 자리가 바뀌었을 때. 그 위의 마킹은 다시 맞춘다 */
  readonly onDidChangePieces: Event<{ sourceId: SourceId; pages: readonly number[] }>;
  /** 파일이면 처음 볼 때 번호를 준다. 없으면 `not_found` */
  resolve(target: Pick<Target, 'uri' | 'sourceId'>): Promise<SourceRecord>;
  get(sourceId: SourceId): Promise<SourceRecord>;
  /** 이미 번호를 받은 파일만. 문서를 열기만 해도 자료로 올리지는 않는다 */
  find(uri: Uri): Promise<SourceRecord | null>;
  /** 폴더는 안의 자료로 푼다. 열 수 없는 것은 까닭과 함께 뺀다 */
  collect(targets: readonly Pick<Target, 'uri' | 'sourceId' | 'label'>[]): Promise<{ sources: SourceRecord[]; skipped: { label: string; uri: Uri | null; reason: string }[] }>;
  /** 쪽 수를 아직 모르면 열어 본다 */
  describe(record: SourceRecord, signal?: AbortSignal): Promise<SourceRecord>;
  toInfos(records: readonly SourceRecord[]): Promise<SourceInfo[]>;
  outside(): Promise<SourceRecord[]>;
  add(file: { name: string; bytes: Uint8Array; title?: string; url?: string; author?: string | null; taskId?: TaskId | null }): Promise<SourceRecord>;
  remove(sourceId: SourceId): Promise<void>;
  update(sourceId: SourceId, change: (record: SourceRecord) => SourceRecord): Promise<SourceRecord>;
  split(sourceId: SourceId, startPages: readonly number[]): Promise<SourceRecord[]>;

  /** 뒤에서 뜯는다 */
  inspect(sourceIds: readonly SourceId[], options: { pages: readonly number[] | null; methods: Readonly<Record<number, ReadMethod>>; owner: JobOwner | null }): Promise<JobInfo>;
  /** 아직 뜯지 않은 쪽이면 지금 뜯는다 */
  ensurePages(sourceId: SourceId, pages: readonly number[], signal?: AbortSignal): Promise<void>;
  /** 문서에 나온 순서 */
  pieces(sourceId: SourceId, page?: number): Promise<Piece[]>;
  getPieces(ids: readonly PieceId[]): Promise<Piece[]>;
  /** 말 가운데 하나라도 든 조각. total은 자르기 전의 수 */
  searchPieces(query: { terms: readonly string[]; sourceIds: readonly SourceId[]; limit: number }): Promise<{ pieces: Piece[]; total: number }>;
  fixPiece(pieceId: PieceId, text: string | null, by: 'agent' | 'user'): Promise<Piece>;
  correct(fix: UserFix): Promise<void>;
  /** 글로 읽은 전체 */
  readText(sourceId: SourceId, signal?: AbortSignal): Promise<string>;
  bytes(sourceId: SourceId): Promise<{ bytes: Uint8Array; version: string }>;
  pageImage(sourceId: SourceId, page: number, width: number, signal?: AbortSignal): Promise<Uint8Array>;

  openViewing(input: { taskId: TaskId; agentId: AgentId; sourceId: SourceId; pieces: readonly Piece[]; pages: readonly number[] }): Promise<Viewing>;
  getViewings(ids: readonly ViewingId[]): Promise<Viewing[]>;
  /** 화면에 알린다 */
  notify(what: 'source' | 'marks' | 'links', refs: readonly Ref[]): void;
}

export const pageOf = (piece: Pick<Piece, 'anchor' | 'pieceId'>): number => (piece.anchor.kind === 'page' ? piece.anchor.parts[0]!.page : Number(/\.p(\d+)\.\d+$/.exec(piece.pieceId)?.[1] ?? 1));
export const labelOf = ({ info }: Pick<SourceRecord, 'info'>, page?: number | null): string => (page && info.pages > 1 ? `${info.title} · ${page}쪽` : info.title);
export const targetOf = (record: SourceRecord, page: number | null = null, anchor: Target['anchor'] = null): Target => ({ uri: record.info.uri, sourceId: record.info.sourceId, snapshotId: null, anchor, label: labelOf(record, page) });
