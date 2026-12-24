import { CompareItem, JobId, JobInfo, Piece, PieceId, Shot, SourceCard, SourceHit, SourceId, SourceInfo, SourceText, Target, type Piece as PieceType, type SourceId as Id } from 'contracts';
import { z } from 'zod';
import { createId } from '../../../../base/common/ids';
import { registerAgentTool, type ToolCall } from '../../../../platform/agentTasks/common/agentTool';
import { formatInfo } from '../../../../platform/documentReader/common/documentReader';
import { IImageHostService } from '../../../../platform/images/common/images';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IJobHostService } from '../../../../platform/jobs/common/jobs';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ISourceHostService, labelOf, pageOf, targetOf, type ReadMethod, type SourceRecord } from '../common/sourceHost';
import { captureSource } from '../common/captureSource';
import { materialSources, requireSource, requireSources } from '../common/sourceAccess';

const skippedItem = ({ label, uri, reason }: { label: string; uri: string | null; reason: string }): CompareItem => ({ label, refs: [], target: uri === null ? null : { uri, sourceId: null, snapshotId: null, anchor: null, label }, ok: false, note: reason });
const sum = (records: readonly { pages: number }[]) => records.reduce((total, { pages }) => total + pages, 0).toLocaleString('ko');

registerAgentTool({
  id: 'source.list',
  title: '볼 수 있는 자료 받기',
  description: '자료나 폴더 안의 자료를 쪽 수, 상태, 남은 마킹 벌의 수와 함께 준다. targets를 비우면 붙인 재료 모두. 자료 번호(sourceId)는 여기서 받는다',
  input: { targets: z.array(Target).default([]) },
  output: { sources: z.array(SourceInfo), skipped: z.array(CompareItem) },
  access: 'read',
  say: { doing: '자료 살피는 중', done: ({ sources, skipped }) => `자료 ${sources.length}개 · ${sum(sources)}쪽${skipped.length > 0 ? ` · 뺀 것 ${skipped.length}` : ''}` },
  async run(accessor, { targets }, call) {
    const sources = accessor.get(ISourceHostService);
    for (const { uri } of targets) if (uri !== null) call.scope.requireRead(uri);
    const found = targets.length > 0 ? await sources.collect(targets) : await materialSources(accessor, call);
    const skipped = found.skipped.map(skippedItem);
    const described: SourceRecord[] = [];
    for (const [index, record] of found.sources.entries()) {
      if (!call.scope.canUseSource(record.info, record.taskId === call.taskId)) {
        skipped.push(skippedItem({ label: record.info.title, uri: record.info.uri, reason: '맡긴 범위에 없는 자료입니다' }));
        continue;
      }
      call.report({ done: index, total: found.sources.length });
      // 못 연 자료도 목록에는 있다. 상태가 「못 엶」이다
      described.push(await sources.describe(record, call.signal).catch(() => sources.get(record.info.sourceId)));
    }
    return { sources: await sources.toInfos(described), skipped };
  },
});

/** `{"1-10":"text","11-14":"ocr"}`. 쪽 묶음마다 글을 꺼낼지, 글자를 인식할지 */
function readPlan(plan: Record<string, unknown> | null): Record<number, ReadMethod> {
  const methods: Record<number, ReadMethod> = {};
  for (const [pages, method] of Object.entries(plan ?? {})) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(pages);
    if (!match || (method !== 'text' && method !== 'ocr')) throw new AppError('invalid', `계획을 읽을 수 없습니다: ${pages}`, { hint: '{"1-10":"text","11-14":"ocr"}처럼 적으세요' });
    for (let page = Number(match[1]); page <= Math.min(Number(match[2] ?? match[1]), Number(match[1]) + 5000); page += 1) methods[page] = method;
  }
  return methods;
}
registerAgentTool({
  id: 'source.inspect',
  title: '자료 뜯어보기',
  description: '자료를 글 조각으로 나눠 번호와 자리를 붙인다. 뒤에서 돌므로 바로 다른 일을 해도 된다. 진행은 job.read로 본다. plan은 쪽 묶음마다의 방법({"1-10":"text","11-14":"ocr"})',
  input: { sourceIds: z.array(SourceId).min(1), plan: z.record(z.string(), z.unknown()).nullable().default(null), pages: z.array(z.int().positive()).nullable().default(null) },
  output: { job: JobInfo },
  access: 'record',
  long: true,
  say: { doing: ({ sourceIds }) => `자료 ${sourceIds.length}개 뜯어보기 시작`, done: (_, { sourceIds }) => `자료 ${sourceIds.length}개 · 뒤에서 뜯어보는 중` },
  async run(accessor, { sourceIds, plan, pages }, call) {
    await requireSources(accessor, call, sourceIds);
    const methods = readPlan(plan);
    const job = await accessor.get(ISourceHostService).inspect(sourceIds, { pages: pages ?? (plan ? Object.keys(methods).map(Number) : null), methods, owner: { taskId: call.taskId, agentId: call.agentId } });
    return { job };
  },
});

registerAgentTool({
  id: 'source.split',
  title: '한 파일을 여러 자료로 나누기',
  description: '여러 문서가 묶인 파일의 경계를 적는다. 파일은 그대로다. 쪽 번호도 파일의 것 그대로 쓴다',
  input: { sourceId: SourceId, startPages: z.array(z.int().positive()).min(1) },
  output: { sources: z.array(SourceInfo) },
  access: 'record',
  say: { doing: '나누는 중', done: ({ sources }) => `${sources.length}건으로 나눔` },
  async run(accessor, { sourceId, startPages }, call) {
    await requireSources(accessor, call, [sourceId]);
    const sources = accessor.get(ISourceHostService);
    return { sources: await sources.toInfos(await sources.split(sourceId, startPages)) };
  },
});

const plain = (text: string) => text.replace(/[\s\u200b]+/g, '').normalize('NFKC').toLowerCase();
registerAgentTool({
  id: 'source.saveCard',
  title: '자료 카드 맡기기',
  description: '자료가 무엇인지 적은 카드를 보관한다. 원래 있던 제목(made: false)은 그 쪽에 정말 있어야 한다. 네가 지은 제목은 made: true',
  input: { card: SourceCard },
  output: {},
  access: 'record',
  say: { doing: '자료 카드 보관하는 중', done: (_, { card }) => `자료 카드 보관함 · ${card.what}` },
  target: ({ card }) => ({ uri: null, sourceId: card.sourceId, snapshotId: null, anchor: null, label: card.what }),
  async run(accessor, { card }, call) {
    const [record] = await requireSources(accessor, call, [card.sourceId]);
    const sources = accessor.get(ISourceHostService);
    for (const item of card.outline.filter((entry) => !entry.made)) {
      if (item.page === null) throw new AppError('invalid', `「${item.title}」의 쪽이 없습니다`);
      await sources.ensurePages(card.sourceId, [item.page], call.signal);
      const text = plain((await sources.pieces(card.sourceId, item.page)).map((piece) => piece.text).join(''));
      if (!text.includes(plain(item.title)) && !record!.outline.some((own) => own.page === item.page && plain(own.title) === plain(item.title))) {
        throw new AppError('invalid', `「${item.title}」이 ${item.page}쪽에 없습니다`, { hint: '네가 지은 제목이면 made를 true로 하세요' });
      }
    }
    await sources.update(card.sourceId, (now) => ({ ...now, card }));
    return {};
  },
});

const MAX_HITS = 60;
registerAgentTool({
  id: 'source.search',
  title: '자료에서 찾기',
  description: '뜯어본 글에서 찾는다. 같은 뜻의 다른 말, 영어, 반대되는 말까지 queries에 함께 넣는다. unread가 0이 아니면 아직 못 본 쪽이 있으므로 「없다」고 하지 않는다. sourceIds를 비우면 붙인 재료 모두',
  input: { sourceIds: z.array(SourceId).default([]), queries: z.array(z.string().min(1)).min(1), how: z.array(z.enum(['word', 'meaning', 'outline'])).default(['word', 'outline']), claimId: z.string().nullable().default(null), side: z.enum(['for', 'against']).nullable().default(null) },
  output: { hits: z.array(SourceHit), total: z.number(), unread: z.number() },
  access: 'read',
  say: { doing: ({ queries }) => `${queries.slice(0, 4).join(', ')}(으)로 찾는 중`, done: ({ total, unread }) => `후보 ${total}곳${unread > 0 ? ` · 아직 못 본 쪽 ${unread}` : ''}` },
  async run(accessor, { sourceIds, queries, how, claimId, side }, call) {
    const sources = accessor.get(ISourceHostService);
    const records = sourceIds.length > 0 ? await requireSources(accessor, call, sourceIds) : (await materialSources(accessor, call)).sources;
    const byId = new Map(records.map((record) => [record.info.sourceId, record]));
    const hits: z.input<typeof SourceHit>[] = [];
    let total = 0;
    if (how.includes('outline')) {
      for (const record of records) {
        for (const item of record.card?.outline ?? record.outline) {
          const word = queries.find((query) => item.title.toLowerCase().includes(query.toLowerCase()));
          if (word) hits.push({ target: targetOf(record, item.page), heading: item.title, before: '', text: item.title, after: '', why: `뼈대 · ${word}` });
        }
      }
      total += hits.length;
    }
    // 뜻으로 찾는 모형은 아직 없다. 여러 말로 찾는 것으로 대신한다
    if (how.includes('word') || how.includes('meaning')) {
      const found = await accessor.get(IDatabase).pieces.search({ terms: queries, sourceIds: [...byId.keys()], limit: MAX_HITS });
      total += found.total;
      const pages = new Map<string, PieceType[]>();
      for (const piece of found.pieces.flatMap((body) => Piece.safeParse(body).data ?? [])) {
        const page = pageOf(piece);
        const key = `${piece.sourceId}.${page}`;
        const around = pages.get(key) ?? (await sources.pieces(piece.sourceId, page));
        pages.set(key, around);
        const at = around.findIndex((each) => each.pieceId === piece.pieceId);
        const word = queries.find((query) => piece.text.toLowerCase().includes(query.toLowerCase())) ?? '';
        hits.push({
          target: targetOf(byId.get(piece.sourceId)!, page, piece.anchor),
          heading: around.slice(0, at).findLast((each) => each.kind === 'heading')?.text ?? null,
          before: around[at - 1]?.text ?? '',
          text: piece.text,
          after: around[at + 1]?.text ?? '',
          why: `낱말 · ${word}`,
        });
      }
    }
    const unread = records.reduce((left, { info, readPages }) => left + (info.status === 'unknown' && info.pages === 0 ? 1 : info.pages - readPages.length), 0);
    const id = createId('search');
    await accessor.get(IDatabase).records.searches.put({ id, workspaceId: accessor.get(IWorkspaceHostService).require().id, keys: { task_id: call.taskId, claim_id: claimId }, body: { searchId: id, taskId: call.taskId, agentId: call.agentId, claimId, side, queries, sourceIds: [...byId.keys()], total, at: Date.now() } });
    call.report({ items: hits.slice(0, 20).map((hit) => ({ label: hit.target.label, target: Target.parse(hit.target), status: 'done', note: hit.text.slice(0, 80) })) });
    return { hits: hits.slice(0, MAX_HITS), total, unread };
  },
});

const SECTION_PAGES = 6;
const MAX_PIECES = 400;
/** 자리가 든 쪽들. 자리가 없으면 첫 쪽 */
async function pagesAt(sources: ISourceHostService, record: SourceRecord, { anchor }: Target): Promise<number[]> {
  if (!anchor) return [record.range?.from ?? 1];
  if (anchor.kind === 'page') return [...new Set(anchor.parts.map((part) => part.page))];
  const pieces = await sources.pieces(record.info.sourceId);
  const at = anchor.kind === 'text'
    ? pieces.find((piece) => piece.anchor.kind === 'text' && piece.anchor.end > anchor.start)
    : anchor.kind === 'quote' ? pieces.find((piece) => plain(piece.text).includes(plain(anchor.exact))) : undefined;
  if (!at) throw new AppError('not_found', '그 자리를 자료에서 찾지 못했습니다');
  return [pageOf(at)];
}
const overlaps = (piece: PieceType, anchor: NonNullable<Target['anchor']>): boolean => {
  const own = piece.anchor;
  if (anchor.kind === 'text' && own.kind === 'text') return own.start < anchor.end && anchor.start < own.end;
  if (anchor.kind === 'page' && own.kind === 'page') {
    return own.parts.some((a) => anchor.parts.some((b) => a.page === b.page && a.region.x < b.region.x + b.region.width && b.region.x < a.region.x + a.region.width && a.region.y < b.region.y + b.region.height && b.region.y < a.region.y + a.region.height));
  }
  return anchor.kind === 'quote' && (plain(piece.text).includes(plain(anchor.exact)) || plain(anchor.exact).includes(plain(piece.text)));
};

registerAgentTool({
  id: 'source.read',
  title: '원문 열어 읽기',
  description: '원문을 글 조각 번호와 함께 연다. 마킹과 판정에는 여기서 받은 열람 번호(viewingId)와 조각 번호가 필요하다. 표나 스캔한 쪽은 그림(imageIds)도 함께 본다. section은 절을 통째로, page는 그 쪽만, exact는 그 자리만',
  input: { target: Target, around: z.enum(['section', 'page', 'exact']).default('page'), next: z.string().nullable().default(null) },
  output: { text: SourceText },
  access: 'read',
  target: ({ target }) => target,
  say: { doing: ({ target }) => `${target.label} · 원문 여는 중`, done: ({ text }, { target }) => `${target.label} 읽음 · ${text.pieces.length}조각` },
  async run(accessor, { target, around, next }, call) {
    const sources = accessor.get(ISourceHostService);
    const record = await sources.describe(await requireSource(accessor, call, target), call.signal);
    const { sourceId } = record.info;
    const last = record.range?.to ?? record.info.pages;
    const nextPage = next === null ? null : Number(/^page:(\d+)$/.exec(next)?.[1]);
    if (Number.isNaN(nextPage)) throw new AppError('invalid', '이어 읽을 자리가 맞지 않습니다');
    if (target.anchor && target.anchor.kind !== 'page' && nextPage === null) await sources.ensurePages(sourceId, pagesOfRecord(record), call.signal);
    let pages = nextPage !== null ? [nextPage] : await pagesAt(sources, record, target);
    if (pages.some((page) => page > last || page < (record.range?.from ?? 1))) throw new AppError('not_found', `이 자료는 ${last}쪽까지입니다`);
    await sources.ensurePages(sourceId, pages, call.signal);

    let pieces: PieceType[] = [];
    for (const page of pages) pieces.push(...(await sources.pieces(sourceId, page)));
    if (around === 'exact' && target.anchor) pieces = pieces.filter((piece) => overlaps(piece, target.anchor!));
    if (around === 'section') {
      // 앞으로는 이 절의 제목까지, 뒤로는 다음 제목 앞까지
      const isHeading = (piece: PieceType) => piece.kind === 'heading';
      const start = target.anchor ? Math.max(0, pieces.findIndex((piece) => overlaps(piece, target.anchor!))) : 0;
      const head = pieces.slice(0, start + 1).findLastIndex(isHeading);
      const tail = pieces.findIndex((piece, index) => index > start && isHeading(piece));
      pieces = pieces.slice(Math.max(0, head), tail < 0 ? undefined : tail);
      for (let page = pages.at(-1)! + 1; tail < 0 && page <= last && page < pages[0]! + SECTION_PAGES; page += 1) {
        await sources.ensurePages(sourceId, [page], call.signal);
        const more = await sources.pieces(sourceId, page);
        const stop = more.findIndex(isHeading);
        pieces.push(...(stop < 0 ? more : more.slice(0, stop)));
        pages = [...pages, page];
        if (stop >= 0) break;
      }
    }
    pieces = pieces.slice(0, MAX_PIECES);
    const imageIds: string[] = [];
    if (formatInfo(record.info.format)?.can.includes('capture')) {
      for (const page of pages) {
        const own = pieces.filter((piece) => pageOf(piece) === page);
        if (own.some((piece) => piece.by !== 'file' || piece.kind === 'cell' || piece.kind === 'figure' || piece.kind === 'unknown')) {
          imageIds.push((await accessor.get(IImageHostService).save(await sources.pageImage(sourceId, page, 1200, call.signal), { width: 1200 })).imageId);
        }
      }
    }
    const viewing = await sources.openViewing({ taskId: call.taskId, agentId: call.agentId, sourceId, pieces, pages });
    const following = pages.at(-1)! + 1;
    if (record.info.status === 'failed') call.finishAs('partial', record.failedPages[0]?.reason);
    call.report({ target: targetOf(record, pages[0]!, target.anchor) });
    return { text: { viewingId: viewing.viewingId, sourceId, pieces, imageIds, next: around !== 'exact' && following <= last ? `page:${following}` : null } };
  },
});
const pagesOfRecord = ({ info, range }: SourceRecord) => Array.from({ length: info.pages }, (_, index) => (range?.from ?? 1) + index);

registerAgentTool({
  id: 'source.capture',
  title: '원문의 한 부분을 그림으로 받기',
  description: '표, 차트, 도장, 손글씨처럼 눈으로 봐야 하는 자리를 크게 본다. 자리를 비우면 첫 쪽 전체',
  input: { target: Target, width: z.int().min(100).max(3000).default(1200) },
  output: { shot: Shot },
  access: 'read',
  target: ({ target }) => target,
  say: { doing: ({ target }) => `${target.label} · 크게 보는 중`, done: ({ shot }) => `${shot.target.label} · 그 자리 봄` },
  async run(accessor, { target, width }, call: ToolCall) {
    const record = await accessor.get(ISourceHostService).describe(await requireSource(accessor, call, target), call.signal);
    return { shot: await captureSource(accessor, record, target.anchor, width, call.signal) };
  },
});

registerAgentTool({
  id: 'source.saveText',
  title: '직접 읽은 글 맡기기',
  description: '글자를 인식하지 못했거나 틀리게 인식한 조각을 그림에서 직접 읽어 채운다. 안 보이면 text를 null로. 사람이 고친 글은 바꾸지 못한다',
  input: { pieceId: PieceId, text: z.string().min(1).nullable() },
  output: { piece: Piece },
  access: 'record',
  say: { doing: '읽은 글 넣는 중', done: ({ piece }, { text }) => `${pageOf(piece)}쪽 · ${text === null ? '안 보인다고 적음' : '에이전트가 읽은 글 넣음'}` },
  async run(accessor, { pieceId, text }, call) {
    const sources = accessor.get(ISourceHostService);
    const [piece] = await sources.getPieces([pieceId]);
    if (!piece) throw new AppError('not_found', '없는 글 조각입니다');
    await requireSources(accessor, call, [piece.sourceId]);
    return { piece: await sources.fixPiece(pieceId, text, 'agent') };
  },
});

registerAgentTool({
  id: 'job.read',
  title: '맡긴 일에서 나온 것 받기',
  description: '뒤에서 도는 일의 진행과 결과. result는 다 된 자료, sample은 무슨 자료인지 볼 대표 쪽의 그림, failed는 못 읽은 곳과 까닭',
  input: { jobId: JobId, part: z.enum(['result', 'sample', 'failed']).default('result') },
  output: { job: JobInfo, sources: z.array(SourceInfo), shots: z.array(Shot), problems: z.array(CompareItem) },
  access: 'read',
  say: { doing: '나온 것 받는 중', done: ({ job, sources, shots, problems }) => (shots.length > 0 ? `대표 쪽 ${shots.length}장 봄` : job.status === 'running' || job.status === 'queued' ? `아직 하는 중 · ${job.done ?? 0}/${job.total ?? '?'}쪽` : `자료 ${sources.length}개${problems.length > 0 ? ` · 못 읽은 곳 ${problems.length}` : ''}`) },
  async run(accessor, { jobId, part }, call) {
    const found = await accessor.get(IJobHostService).get(jobId);
    const ids = z.object({ sourceIds: z.array(z.string()) }).safeParse(found?.payload).data?.sourceIds;
    if (!found || !ids) throw new AppError('not_found', '없는 일입니다');
    const sources = accessor.get(ISourceHostService);
    const records = await requireSources(accessor, call, ids);
    const shots: z.input<typeof Shot>[] = [];
    if (part === 'sample') for (const record of records.filter((each) => each.card === null && formatInfo(each.info.format)?.can.includes('capture')).slice(0, 10)) shots.push(await captureSource(accessor, record, null, 900, call.signal));
    const problems = records.flatMap((record) => record.failedPages.map(({ page, reason }): CompareItem => ({ label: labelOf(record, page || null), refs: [{ kind: 'source', id: record.info.sourceId as Id }], target: targetOf(record, page || null, page ? { kind: 'page', parts: [{ page, region: { x: 0, y: 0, width: 1, height: 1 } }] } : null), ok: false, note: reason })));
    return { job: found.job, sources: await sources.toInfos(records.filter((record) => part !== 'result' || record.info.status !== 'reading')), shots, problems: found.error ? [...problems, { label: '맡긴 일', refs: [], target: null, ok: false, note: found.error }] : problems };
  },
});
