import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MarkSet, Piece, type JobInfo, type PieceId, type Ref, type SourceId, type SourceInfo, type Target, type UserFix, type ViewingId } from 'contracts';
import { z } from 'zod';
import { Sequencer } from '../../../../base/common/async';
import { Emitter } from '../../../../base/common/event';
import { createId } from '../../../../base/common/ids';
import { Disposable } from '../../../../base/common/lifecycle';
import { baseName, extensionOf } from '../../../../base/common/path';
import { formatInfo, formatOf, IDocumentReader, type RawPiece, type ReadableFile } from '../../../../platform/documentReader/common/documentReader';
import { IRequestPipeline } from '../../../../platform/pipeline/common/requestPipeline';
import { IEnvironmentService } from '../../../../platform/environment/common/environment';
import { withFileErrors } from '../../../../platform/files/node/fileErrors';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IJobHostService, type JobContext, type JobKind, type JobOwner } from '../../../../platform/jobs/common/jobs';
import { IOcrService } from '../../../../platform/ocr/common/ocr';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ISourceHostService, pageOf, SourceRecord, Viewing, type ReadMethod } from '../common/sourceHost';
import { SourceChanged } from '../common/sources';

const InspectPayload = z.object({ sourceIds: z.array(z.string()), pages: z.array(z.int()).nullable(), methods: z.record(z.string(), z.enum(['text', 'ocr'])) });
type InspectPayload = z.infer<typeof InspectPayload>;
/** 한 번에 일꾼에게 맡기는 쪽 수. 작을수록 진행이 자주 보인다 */
const CHUNK = 8;
const OCR_WIDTH = 2000;
const NO_FILES = 2000;

const hashOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);
const refOf = (sourceId: SourceId): Ref => ({ kind: 'source', id: sourceId });
export const pagesOf = ({ info, range: own }: SourceRecord): number[] => (own ? range(own.from, own.to) : range(1, info.pages));

/** 자료의 번호, 사본, 글 조각, 열람 기록을 맡는 한 곳 */
class SourceHostService extends Disposable implements ISourceHostService {
  private readonly changedPieces = this.register(new Emitter<{ sourceId: SourceId; pages: readonly number[] }>());
  readonly onDidChangePieces = this.changedPieces.event;
  private readonly records;
  private readonly viewings;
  private readonly sequence = new Sequencer();
  private readonly inspecting: JobKind<InspectPayload>;

  constructor(
    private readonly channel: IWindowChannel,
    private readonly database: IDatabase,
    private readonly workspaces: IWorkspaceHostService,
    private readonly environment: IEnvironmentService,
    private readonly reader: IDocumentReader,
    private readonly ocr: IOcrService,
    private readonly jobs: IJobHostService,
    private readonly requests: IRequestPipeline,
  ) {
    super();
    this.records = new RecordStore(database.records.sources, SourceRecord, workspaces, ({ info, hash }) => ({ id: info.sourceId, keys: { uri: info.uri, content_hash: hash } }));
    this.viewings = new RecordStore(database.records.viewings, Viewing, workspaces, (viewing) => ({ id: viewing.viewingId, keys: { task_id: viewing.taskId, source_id: viewing.sourceId } }));
    this.inspecting = { kind: 'source.inspect', label: '자료 뜯어보기', payload: InspectPayload, run: (payload, context) => this.runInspect(payload, context) };
    jobs.registerKind(this.inspecting);
  }

  // 번호 주기

  async get(sourceId: SourceId): Promise<SourceRecord> {
    const record = await this.records.get(sourceId);
    if (!record) throw new AppError('not_found', '없는 자료입니다');
    return record;
  }
  async resolve({ uri, sourceId }: Pick<Target, 'uri' | 'sourceId'>): Promise<SourceRecord> {
    if (sourceId !== null) {
      const record = await this.get(sourceId);
      return record.info.uri === null || record.range ? record : this.resolveFile(record.info.uri).catch((error: unknown) => {
        // 파일이 없어졌어도 남겨 둔 마킹은 볼 수 있어야 한다
        if (AppError.from(error).code === 'not_found') return record;
        throw error;
      });
    }
    if (uri === null) throw new AppError('invalid', '자료나 문서를 가리켜야 합니다');
    return this.resolveFile(uri);
  }
  async find(uri: string): Promise<SourceRecord | null> {
    return (await this.records.list({ keys: { uri } })).find((record) => record.range === null) ?? null;
  }
  private resolveFile(uri: string): Promise<SourceRecord> {
    const format = formatOf(uri);
    if (!format) throw new AppError('invalid', `아직 열 수 없는 형식입니다: ${extensionOf(uri) || uri}`);
    return this.sequence.run(`uri:${uri}`, () =>
      withFileErrors(async () => {
        const { files } = this.workspaces.require();
        const { mtimeMs, size } = await files.stat(uri);
        const version = `${mtimeMs}-${size}`;
        const known = (await this.records.list({ keys: { uri } })).find((record) => record.range === null);
        if (known && known.version === version) return known;
        const { data } = await files.readBytes(uri);
        const hash = hashOf(data);
        if (known) {
          if (known.hash === hash) return this.save({ ...known, version });
          // 내용이 바뀌었다. 번호와 카드는 두고 글은 다시 읽는다
          return this.save({ ...known, hash, version, readPages: [], failedPages: [], info: { ...known.info, status: 'unknown', pages: 0, pagesRead: 0, pagesFailed: 0 } });
        }
        const same = (await this.records.list({ keys: { content_hash: hash } })).find((record) => record.range === null && record.copy === null);
        if (same) return same.info.uri !== null && (await files.exists(same.info.uri)) ? same : this.save({ ...same, version, info: { ...same.info, uri, title: baseName(uri) } });
        return this.save(newRecord({ uri, title: baseName(uri), format, hash, version }));
      }),
    );
  }
  async add({ name, bytes, title, url, author = null, taskId = null }: Parameters<ISourceHostService['add']>[0]): Promise<SourceRecord> {
    const clean = baseName(name.replaceAll('\\', '/')).replace(/[<>:"|?*\u0000-\u001f]/g, '_').slice(-120) || '자료';
    const format = formatOf(clean);
    if (!format) throw new AppError('invalid', `아직 열 수 없는 형식입니다: ${clean}`);
    const hash = hashOf(bytes);
    const same = (await this.records.list({ keys: { content_hash: hash } })).find((record) => record.copy !== null && record.url === (url ?? null) && record.range === null);
    if (same) return same;
    const record: SourceRecord = { ...newRecord({ uri: null, title: title?.trim() || clean, format, hash, version: hash.slice(0, 16) }), copy: clean, url: url ?? null, author, taskId };
    if (url !== undefined) record.info.fetchedAt = Date.now();
    const folder = join(this.environment.sourcesPath, record.info.sourceId);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, clean), bytes);
    return this.save(record);
  }
  async remove(sourceId: SourceId): Promise<void> {
    const record = await this.get(sourceId);
    if (record.copy === null) throw new AppError('invalid', '작업 폴더 안의 자료는 파일 목록에서 지우세요');
    await this.records.remove({ ids: [sourceId] });
    await this.database.pieces.replace(sourceId, []);
    if (!record.range) await rm(join(this.environment.sourcesPath, sourceId), { recursive: true, force: true });
    this.notify('source', [refOf(sourceId)]);
  }
  async outside(): Promise<SourceRecord[]> {
    return (await this.records.list()).filter((record) => record.copy !== null && record.range === null);
  }

  async collect(targets: Parameters<ISourceHostService['collect']>[0]): Promise<Awaited<ReturnType<ISourceHostService['collect']>>> {
    const sources = new Map<SourceId, SourceRecord>();
    const skipped: Awaited<ReturnType<ISourceHostService['collect']>>['skipped'] = [];
    const take = async (target: Pick<Target, 'uri' | 'sourceId' | 'label'>) => {
      try {
        const record = await this.resolve(target);
        sources.set(record.info.sourceId, record);
      } catch (error) {
        skipped.push({ label: target.label, uri: target.uri, reason: AppError.from(error).message });
      }
    };
    for (const target of targets) {
      if (target.uri === null || (await this.isFile(target.uri))) {
        await take(target);
        continue;
      }
      const { files } = this.workspaces.require();
      const inside = await withFileErrors(() => files.listNames(target.uri!, { recursive: true })).catch(() => null);
      if (!inside) {
        skipped.push({ label: target.label, uri: target.uri, reason: '없는 문서나 폴더입니다' });
        continue;
      }
      const readable = inside.filter((entry) => entry.kind === 'file' && formatOf(entry.path) !== null);
      if (readable.length > NO_FILES) skipped.push({ label: target.label, uri: target.uri, reason: `자료가 ${NO_FILES}개를 넘어 나머지는 뺐습니다` });
      for (const entry of readable.slice(0, NO_FILES)) await take({ uri: entry.path, sourceId: null, label: entry.name });
    }
    return { sources: [...sources.values()], skipped };
  }
  private isFile(uri: string): Promise<boolean> {
    return uri === '' ? Promise.resolve(false) : this.workspaces.require().files.stat(uri).then((stat) => stat.kind === 'file', () => false);
  }

  async toInfos(records: readonly SourceRecord[]): Promise<SourceInfo[]> {
    const sets = (await this.database.records.mark_sets.list({ workspaceId: this.workspaces.require().id })).flatMap((body) => MarkSet.safeParse(body).data ?? []);
    return records.map(({ info }) => ({ ...info, markSets: sets.filter((set) => set.sourceIds.includes(info.sourceId)).length }));
  }
  update(sourceId: SourceId, change: (record: SourceRecord) => SourceRecord): Promise<SourceRecord> {
    return this.sequence.run(sourceId, async () => this.save(change(await this.get(sourceId))));
  }
  private async save(record: SourceRecord): Promise<SourceRecord> {
    await this.records.put(record);
    this.notify('source', [refOf(record.info.sourceId)]);
    return record;
  }

  // 뜯기

  /** 요금제로 가르는 형식인지. 뜯거나 그리기 전에 부른다 */
  private async requireFormat({ info }: SourceRecord): Promise<void> {
    if (info.format === 'office') await this.requests.run({ name: 'source.read', from: 'host', feature: 'office' }, () => undefined);
  }
  async describe(record: SourceRecord, signal?: AbortSignal): Promise<SourceRecord> {
    await this.requireFormat(record);
    if (record.info.pages > 0 || record.range) return record;
    const { sourceId } = record.info;
    try {
      const found = await this.reader.describe(this.fileOf(record), signal);
      return await this.update(sourceId, (now) => ({
        ...now,
        author: now.author ?? found.author,
        outline: found.outline,
        failedPages: found.emptyPages.map((page) => ({ page, reason: NO_TEXT })),
        info: { ...now.info, pages: found.pages, pagesFailed: found.emptyPages.length },
      }));
    } catch (error) {
      if (signal?.aborted) throw error;
      const { message } = AppError.from(error);
      await this.update(sourceId, (now) => ({ ...now, failedPages: [{ page: 0, reason: message }], info: { ...now.info, status: 'failed' } }));
      throw error;
    }
  }
  async inspect(sourceIds: readonly SourceId[], { pages, methods, owner }: { pages: readonly number[] | null; methods: Readonly<Record<number, ReadMethod>>; owner: JobOwner | null }): Promise<JobInfo> {
    const first = (await this.records.get(sourceIds[0] ?? ''))?.info.title ?? '자료';
    const title = sourceIds.length > 1 ? `${first} 외 ${sourceIds.length - 1}개` : first;
    return this.jobs.enqueue(this.inspecting, title, { sourceIds: [...sourceIds], pages: pages && [...pages], methods }, owner);
  }
  private async runInspect({ sourceIds, pages, methods }: InspectPayload, context: JobContext): Promise<string> {
    const work: { record: SourceRecord; pages: number[] }[] = [];
    for (const sourceId of sourceIds) {
      const record = await this.get(sourceId).then((found) => this.describe(found, context.signal)).catch((error: unknown) => {
        if (context.signal.aborted) throw error;
        return null;
      });
      // 못 연 자료 하나 때문에 나머지를 멈추지 않는다. 까닭은 자료에 적혀 있다
      if (!record) continue;
      const wanted = pagesOf(record).filter((page) => (pages ? pages.includes(page) : !record.readPages.includes(page)));
      if (wanted.length > 0) work.push({ record, pages: wanted });
      else await this.settle(sourceId);
    }
    const total = work.reduce((sum, item) => sum + item.pages.length, 0);
    let done = 0;
    context.progress(0, total);
    for (const { record, pages: all } of work) {
      const { sourceId } = record.info;
      const before = done;
      await this.update(sourceId, (now) => ({ ...now, info: { ...now.info, status: 'reading' } }));
      try {
        let left = all;
        while (left.length > 0) {
          const next = context.inOrder(left).slice(0, CHUNK);
          left = left.filter((page) => !next.includes(page));
          await this.readPages(record, next.filter((page) => !context.isSkipped(page)), methods, context.signal);
          done += next.length;
          context.progress(done, total);
        }
      } catch (error) {
        if (context.signal.aborted) throw error;
        const { message } = AppError.from(error);
        done = before + all.length;
        await this.update(sourceId, (now) => ({ ...now, failedPages: merge(now.failedPages, all.filter((page) => !now.readPages.includes(page)).map((page) => ({ page, reason: message }))) }));
      } finally {
        await this.settle(sourceId);
      }
    }
    if ((await Promise.all(sourceIds.map((id) => this.records.get(id)))).some((record) => record && record.card === null && record.info.status !== 'failed')) context.needs('identity');
    return `자료 ${sourceIds.length}개 · ${total}쪽 봄`;
  }
  /** 센 것으로 상태를 정한다 */
  private settle(sourceId: SourceId): Promise<SourceRecord> {
    return this.update(sourceId, (now) => {
      const all = pagesOf(now);
      const read = now.readPages.length;
      const status = all.length === 0 ? 'failed' : read >= all.length ? 'ready' : read > 0 ? 'partial' : now.failedPages.length > 0 ? 'failed' : 'unknown';
      return { ...now, info: { ...now.info, status, pagesRead: read, pagesFailed: now.failedPages.filter(({ page }) => page > 0).length } };
    });
  }
  async ensurePages(sourceId: SourceId, pages: readonly number[], signal: AbortSignal = new AbortController().signal): Promise<void> {
    const record = await this.describe(await this.get(sourceId), signal);
    const all = pagesOf(record);
    const missing = pages.filter((page) => all.includes(page) && !record.readPages.includes(page) && !record.failedPages.some((failed) => failed.page === page && failed.reason !== NO_TEXT));
    if (missing.length === 0) return;
    await this.readPages(record, missing, {}, signal);
    // 뒤에서 뜯는 중이면 그쪽이 마칠 때 상태를 정한다
    if ((await this.get(sourceId)).info.status !== 'reading') await this.settle(sourceId);
  }

  private async readPages(record: SourceRecord, pages: readonly number[], methods: Readonly<Record<number, ReadMethod>>, signal: AbortSignal): Promise<void> {
    if (pages.length === 0) return;
    const { sourceId } = record.info;
    const file = this.fileOf(record);
    const byText = pages.filter((page) => methods[page] !== 'ocr');
    const read = new Map((byText.length > 0 ? await this.reader.readPieces(file, byText, signal) : []).map(({ page, pieces }) => [page, pieces.map((piece): ReadPiece => ({ ...piece, by: 'file', sure: 1 }))]));
    const failed: SourceRecord['failedPages'] = [];
    const isText = formatInfo(file.format)?.anchor === 'text';
    for (const page of pages) {
      if ((read.get(page)?.length ?? 0) > 0 || isText) continue;
      signal.throwIfAborted();
      const recognized = await this.recognize(file, page, signal).catch((error: unknown) => {
        if (signal.aborted) throw error;
        failed.push({ page, reason: AppError.from(error).message });
        return null;
      });
      // 못 읽은 쪽도 자리는 남긴다. 에이전트나 사람이 직접 읽어 채울 수 있다
      read.set(page, recognized ?? [{ kind: 'unknown', text: '', by: 'ocr', sure: 0, anchor: { kind: 'page', parts: [{ page, region: { x: 0, y: 0, width: 1, height: 1 } }] } }]);
    }
    const { fixes } = await this.get(sourceId);
    const fixedPages = new Set<number>();
    const pieces = pages.flatMap((page) =>
      (read.get(page) ?? []).map(({ kind, text, anchor, by, sure }, index): Piece => {
        const pieceId = `${sourceId}.p${page}.${index + 1}`;
        const fix = fixes[pieceId];
        const isFixed = fix !== undefined && fix.original === text;
        if (isFixed) fixedPages.add(page);
        return { pieceId, sourceId, kind: isFixed && kind === 'unknown' ? 'sentence' : kind, text: isFixed ? fix.text : text, anchor, by: isFixed ? fix.by : by, sure: isFixed ? 1 : sure };
      }),
    );
    await this.database.pieces.replace(sourceId, pieces.map(toStored), pages);
    const stillFailed = failed.filter(({ page }) => !fixedPages.has(page));
    const good = pages.filter((page) => !stillFailed.some((item) => item.page === page));
    await this.update(sourceId, (now) => {
      const failedPages = merge(now.failedPages.filter(({ page }) => !good.includes(page)), stillFailed);
      const readPages = [...new Set([...now.readPages, ...good])].filter((page) => !stillFailed.some((item) => item.page === page)).sort((a, b) => a - b);
      return { ...now, readPages, failedPages, info: { ...now.info, pagesRead: readPages.length, pagesFailed: failedPages.length } };
    });
    this.changedPieces.fire({ sourceId, pages });
  }
  private async recognize(file: ReadableFile, page: number, signal: AbortSignal): Promise<ReadPiece[]> {
    if (!this.ocr.available) throw new AppError('not_found', NO_ENGINE);
    const found = await this.ocr.recognize(await this.reader.pageImage(file, page, OCR_WIDTH, signal), signal);
    return found.filter(({ regions, text }) => regions.length > 0 && text.trim()).map(({ text, kind, regions, sure }) => ({ kind, text: text.trim(), by: 'ocr', sure, anchor: { kind: 'page', parts: regions.map((region) => ({ page, region })) } }));
  }

  async split(sourceId: SourceId, startPages: readonly number[]): Promise<SourceRecord[]> {
    const parent = await this.describe(await this.get(sourceId));
    if (parent.range) throw new AppError('invalid', '이미 나눈 자료입니다. 묶인 자료를 나누세요');
    const starts = [...new Set([1, ...startPages])].sort((a, b) => a - b);
    if (starts.some((page) => !Number.isInteger(page) || page < 1 || page > parent.info.pages)) throw new AppError('invalid', `쪽은 1부터 ${parent.info.pages}까지입니다`);
    const before = (await this.records.list()).filter((record) => record.range?.parentId === sourceId);
    for (const { info } of before) {
      await this.database.pieces.replace(info.sourceId, []);
      await this.records.remove({ ids: [info.sourceId] });
    }
    const parts: SourceRecord[] = [];
    for (const [index, from] of starts.entries()) {
      const to = (starts[index + 1] ?? parent.info.pages + 1) - 1;
      const childId = createId('src');
      const pieces = (await this.pieces(sourceId)).filter((piece) => pageOf(piece) >= from && pageOf(piece) <= to);
      await this.database.pieces.replace(childId, pieces.map((piece) => toStored({ ...piece, sourceId: childId, pieceId: piece.pieceId.replace(sourceId, childId) })));
      const inside = (page: number) => page >= from && page <= to;
      const readPages = parent.readPages.filter(inside);
      const failedPages = parent.failedPages.filter(({ page }) => inside(page));
      const pages = to - from + 1;
      parts.push({
        ...parent,
        range: { parentId: sourceId, from, to },
        card: null,
        fixes: {},
        readPages,
        failedPages,
        outline: parent.outline.filter(({ page }) => page !== null && inside(page)),
        info: { ...parent.info, sourceId: childId, title: `${parent.info.title} (${from}~${to}쪽)`, pages, pagesRead: readPages.length, pagesFailed: failedPages.length, status: readPages.length >= pages ? 'ready' : readPages.length > 0 ? 'partial' : 'unknown' },
      });
    }
    await this.records.put(...parts);
    this.notify('source', [sourceId, ...parts.map(({ info }) => info.sourceId)].map(refOf));
    return parts;
  }

  // 글 조각

  async pieces(sourceId: SourceId, page?: number): Promise<Piece[]> {
    return parsePieces(await this.database.pieces.list(sourceId, page === undefined ? {} : { page }));
  }
  async getPieces(ids: readonly PieceId[]): Promise<Piece[]> {
    return parsePieces(await this.database.pieces.get(ids));
  }
  async searchPieces(query: { terms: readonly string[]; sourceIds: readonly SourceId[]; limit: number }): Promise<{ pieces: Piece[]; total: number }> {
    const { pieces, total } = await this.database.pieces.search(query);
    return { pieces: parsePieces(pieces), total };
  }
  async fixPiece(pieceId: PieceId, text: string | null, by: 'agent' | 'user'): Promise<Piece> {
    const [piece] = await this.getPieces([pieceId]);
    if (!piece) throw new AppError('not_found', '없는 글 조각입니다');
    if (by === 'agent' && piece.by === 'user') throw new AppError('denied', '사람이 고친 글은 바꾸지 않습니다');
    if (text === null) return piece;
    const page = pageOf(piece);
    const fixed: Piece = { ...piece, text, by, sure: by === 'user' ? 1 : 0.8, kind: piece.kind === 'unknown' ? 'sentence' : piece.kind };
    await this.database.pieces.put(toStored(fixed));
    await this.update(piece.sourceId, (now) => {
      const original = now.fixes[pieceId]?.original ?? piece.text;
      const readPages = [...new Set([...now.readPages, page])].sort((a, b) => a - b);
      const failedPages = now.failedPages.filter((failed) => failed.page !== page);
      return { ...now, readPages, failedPages, fixes: { ...now.fixes, [pieceId]: { original, text, by } }, info: { ...now.info, pagesRead: readPages.length, pagesFailed: failedPages.length } };
    });
    await this.settle(piece.sourceId);
    this.changedPieces.fire({ sourceId: piece.sourceId, pages: [page] });
    return fixed;
  }
  async correct({ sourceId, kind, pieceId, value, page }: UserFix): Promise<void> {
    if (kind === 'text') {
      if (pieceId === null) throw new AppError('invalid', '어느 글인지 있어야 합니다');
      await this.fixPiece(pieceId, value, 'user');
    } else if (kind === 'split') {
      if (page === null) throw new AppError('invalid', '어느 쪽에서 나눌지 있어야 합니다');
      const parts = (await this.records.list()).flatMap((record) => (record.range?.parentId === sourceId ? [record.range.from] : []));
      await this.split(sourceId, [...parts, page]);
    } else {
      await this.update(sourceId, (now) => {
        const card = now.card ?? { sourceId, what: '', author: now.author ?? '', date: '', outline: now.outline, contains: {}, sure: 'sure' as const, cautions: [] };
        if (kind === 'identity') return { ...now, card: { ...card, what: value, sure: 'sure' } };
        const outline = [...card.outline.filter((item) => item.page !== page), { title: value, depth: 0, page, made: true }].sort((a, b) => (a.page ?? 0) - (b.page ?? 0));
        return { ...now, card: { ...card, outline } };
      });
    }
  }

  // 파일과 그림

  private fileOf({ info, copy, version, range: own }: SourceRecord): ReadableFile {
    if (copy !== null) return { path: join(this.environment.sourcesPath, own?.parentId ?? info.sourceId, copy), version, format: info.format };
    if (info.uri === null) throw new AppError('not_found', '파일이 없어진 자료입니다');
    return { path: join(this.workspaces.require().rootPath, info.uri), version, format: info.format };
  }
  async readText(sourceId: SourceId, signal?: AbortSignal): Promise<string> {
    return this.reader.readText(this.fileOf(await this.describe(await this.get(sourceId), signal)), signal);
  }
  async bytes(sourceId: SourceId): Promise<{ bytes: Uint8Array; version: string }> {
    const record = await this.get(sourceId);
    const bytes = await readFile(this.fileOf(record).path).catch((error: unknown) => {
      throw new AppError('not_found', '자료의 파일이 없습니다', { cause: error });
    });
    return { bytes: new Uint8Array(bytes), version: record.version };
  }
  async pageImage(sourceId: SourceId, page: number, width: number, signal?: AbortSignal): Promise<Uint8Array> {
    const record = await this.get(sourceId);
    await this.requireFormat(record);
    return this.reader.pageImage(this.fileOf(record), page, width, signal);
  }

  // 열람 기록

  async openViewing({ taskId, agentId, sourceId, pieces, pages }: Parameters<ISourceHostService['openViewing']>[0]): Promise<Viewing> {
    const viewing: Viewing = { viewingId: createId('view'), taskId, agentId, sourceId, pages: [...pages], pieceIds: pieces.map((piece) => piece.pieceId), at: Date.now() };
    await this.viewings.put(viewing);
    return viewing;
  }
  getViewings(ids: readonly ViewingId[]): Promise<Viewing[]> {
    return this.viewings.getMany(ids);
  }
  notify(what: 'source' | 'marks' | 'links', refs: readonly Ref[]): void {
    this.channel.notify(SourceChanged, { what, refs: [...refs] });
  }
}
registerSingleton(ISourceHostService, SourceHostService, [IWindowChannel, IDatabase, IWorkspaceHostService, IEnvironmentService, IDocumentReader, IOcrService, IJobHostService, IRequestPipeline]);

const NO_TEXT = '글이 없는 쪽입니다';
const NO_ENGINE = '글자를 인식하는 엔진이 아직 없어 읽지 못했습니다';
type ReadPiece = RawPiece & Pick<Piece, 'by' | 'sure'>;
const merge = (before: SourceRecord['failedPages'], added: SourceRecord['failedPages']) => [...before.filter(({ page }) => !added.some((item) => item.page === page)), ...added].sort((a, b) => a.page - b.page);
const toStored = (piece: Piece) => ({ id: piece.pieceId, sourceId: piece.sourceId, page: pageOf(piece), text: piece.text, body: piece });
const parsePieces = (bodies: readonly unknown[]) => bodies.flatMap((body) => Piece.safeParse(body).data ?? []);

const newRecord = ({ uri, title, format, hash, version }: { uri: string | null; title: string; format: string; hash: string; version: string }): SourceRecord => ({
  info: { sourceId: createId('src'), uri, title, format, pages: 0, status: 'unknown', pagesRead: 0, pagesFailed: 0, markSets: 0, fetchedAt: null },
  card: null, hash, version, copy: null, url: null, author: null, outline: [], range: null, readPages: [], failedPages: [], fixes: {}, taskId: null, reference: null, addedAt: Date.now(),
});
