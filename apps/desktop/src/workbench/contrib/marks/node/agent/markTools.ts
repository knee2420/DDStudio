import { CompareItem, Field, Link, Mark, MarkId, MarkLabel, MarkSet, MarkSetId, SourceId, ViewingId, type Piece } from 'contracts';
import { z } from 'zod';
import { createId } from '../../../../../base/common/ids';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { ISourceHostService } from '../../../sources/common/sourceHost';
import { requireSources } from '../../../sources/common/agent/sourceAccess';
import { captureSource } from '../../../sources/common/captureSource';
import { IMarkHostService } from '../../common/markHost';
import { joinAnchors, quoteOf } from '../../common/placeMark';

const failedItem = (label: string, note: string): CompareItem => ({ label, refs: [], target: null, ok: false, note });
function checkLabels(labels: readonly MarkLabel[]): void {
  if (new Set(labels.map((label) => label.id)).size !== labels.length) throw new AppError('invalid', '이름표의 번호가 겹칩니다');
}

registerAgentTool({
  id: 'marks.listSets',
  title: '남아 있는 마킹 벌 보기',
  description: '이 자료에 전에 남긴 마킹 벌을 요청, 이름표, 어디까지 읽었는지와 함께 준다. 같은 뜻의 요청이면 이어 쓴다',
  input: { sourceIds: z.array(SourceId).min(1) },
  output: { sets: z.array(MarkSet) },
  access: 'read',
  say: { doing: '전에 남긴 마킹 보는 중', done: ({ sets }) => (sets.length === 0 ? '전에 남긴 마킹 없음' : `마킹 ${sets.length}벌 · ${sets.map((set) => set.request.slice(0, 20)).join(', ')}`) },
  async run(accessor, { sourceIds }, call) {
    await requireSources(accessor, call, sourceIds);
    return { sets: await accessor.get(IMarkHostService).sets(sourceIds) };
  },
});

registerAgentTool({
  id: 'marks.createSet',
  title: '마킹 벌 만들기',
  description: '이 요청에 맞는 이름표로 새 벌을 만든다. 이름표는 요청마다 다르다. 셋에서 일곱쯤이 알맞다. fields에는 짚을 때 함께 적을 값의 이름을 넣는다',
  input: { request: z.string().min(1), sourceIds: z.array(SourceId).min(1), labels: z.array(MarkLabel).min(1).max(12) },
  output: { set: MarkSet },
  access: 'record',
  say: { doing: '새 마킹 준비하는 중', done: ({ set }) => `새 마킹 · ${set.labels.map((label) => label.name).join(' / ')}` },
  async run(accessor, { request, sourceIds, labels }, call) {
    await requireSources(accessor, call, sourceIds);
    checkLabels(labels);
    const set: MarkSet = { markSetId: createId('set'), taskId: call.taskId, request, labels, sourceIds: [...new Set(sourceIds)], readPages: {} };
    await accessor.get(IMarkHostService).putSet(set);
    return { set };
  },
});

registerAgentTool({
  id: 'marks.updateSet',
  title: '이름표 고치기',
  description: '이름표를 더하거나 나눈다. 이미 짚은 것은 남는다. 새 이름표로 앞의 쪽을 다시 봐야 하면 reread에 쪽을 넣는다',
  input: { markSetId: MarkSetId, labels: z.array(MarkLabel).min(1).max(12), reread: z.array(z.int().positive()).default([]) },
  output: { set: MarkSet },
  access: 'record',
  say: { doing: '이름표 고치는 중', done: ({ set }, { reread }) => `이름표 ${set.labels.map((label) => label.name).join(' / ')}${reread.length > 0 ? ` · ${reread.length}쪽 다시 봄` : ''}` },
  async run(accessor, { markSetId, labels, reread }, call) {
    const marks = accessor.get(IMarkHostService);
    const before = await marks.getSet(markSetId);
    await requireSources(accessor, call, before.sourceIds);
    checkLabels(labels);
    // 이미 쓴 이름표를 없애면 그 마킹이 무엇인지 알 수 없게 된다
    const used = new Set((await marks.marksOf({ markSetId })).map((mark) => mark.labelId));
    const kept = before.labels.filter((label) => used.has(label.id) && !labels.some((next) => next.id === label.id));
    const set: MarkSet = { ...before, labels: [...labels, ...kept], readPages: Object.fromEntries(Object.entries(before.readPages).map(([id, pages]) => [id, pages.filter((page) => !reread.includes(page))])) };
    await marks.putSet(set);
    return { set };
  },
});

const NewMark = z.object({ markId: MarkId.nullable().default(null), pieceIds: z.array(z.string()).min(1).max(40), labelId: z.string(), reason: z.string(), fields: z.array(Field).default([]), weight: z.enum(['key', 'side', 'unused']).nullable().default(null) });
/** 눈으로 봐야 하는 것은 그 자리의 그림도 떠 둔다 */
const needsImage = (pieces: readonly Piece[]) => pieces.some((piece) => piece.anchor.kind === 'page' && (piece.by !== 'file' || ['cell', 'figure', 'unknown'].includes(piece.kind)));

registerAgentTool({
  id: 'marks.add',
  title: '마킹 맡기기',
  description: '방금 연 원문(viewingId)에서 글 조각 번호로 짚는다. 자리와 글은 앱이 채운다. 열지 않은 조각은 받지 않는다. 짚을 것이 없어도 읽은 쪽은 readPages에 적는다',
  input: { markSetId: MarkSetId, viewingId: ViewingId, marks: z.array(NewMark).max(200), readPages: z.array(z.int().positive()).default([]) },
  output: { marks: z.array(Mark), failed: z.array(CompareItem) },
  access: 'record',
  say: { doing: '마킹 보관하는 중', done: ({ marks, failed }) => `마킹 ${marks.length}${failed.length > 0 ? ` · 못 짚음 ${failed.length}` : ''}` },
  async run(accessor, { markSetId, viewingId, marks: given, readPages }, call) {
    const sources = accessor.get(ISourceHostService);
    const store = accessor.get(IMarkHostService);
    const set = await store.getSet(markSetId);
    const [viewing] = await sources.getViewings([viewingId]);
    if (!viewing || viewing.taskId !== call.taskId) throw new AppError('not_found', '없는 열람 번호입니다', { hint: 'source.read로 원문을 먼저 여세요' });
    if (viewing.agentId !== call.agentId) throw new AppError('denied', '다른 에이전트가 연 것입니다. 직접 여세요');
    if (!set.sourceIds.includes(viewing.sourceId)) throw new AppError('invalid', '이 벌에 든 자료가 아닙니다');
    const record = await sources.get(viewing.sourceId);

    const added: Mark[] = [];
    const failed: CompareItem[] = [];
    for (const { pieceIds, ...own } of given) {
      const label = set.labels.find((each) => each.id === own.labelId);
      const title = `${label?.name ?? own.labelId} · ${own.reason.slice(0, 40)}`;
      const outside = pieceIds.filter((id) => !viewing.pieceIds.includes(id));
      const missing = label?.fields.filter((name) => !own.fields.some((field) => field.name === name)) ?? [];
      const pieces = await sources.getPieces(pieceIds);
      if (!label) failed.push(failedItem(title, '이 벌에 없는 이름표입니다'));
      else if (outside.length > 0) failed.push(failedItem(title, `열지 않은 조각입니다: ${outside.join(', ')}`));
      else if (pieces.length !== new Set(pieceIds).size) failed.push(failedItem(title, '그사이 없어진 조각입니다. 다시 여세요'));
      else if (missing.length > 0) failed.push(failedItem(title, `함께 적을 값이 빠졌습니다: ${missing.join(', ')}`));
      else {
        const anchor = joinAnchors(pieces);
        const imageId = needsImage(pieces) ? (await captureSource(accessor, record, anchor, 900, call.signal)).imageId : null;
        added.push({ ...own, markId: own.markId ?? createId('mark'), markSetId, sourceId: viewing.sourceId, pieceIds: pieces.map((piece) => piece.pieceId), anchor, quote: quoteOf(pieces), imageId, state: 'placed', agentId: call.agentId });
      }
    }
    // 남의 벌에 있는 번호를 덮어쓰지 않는다
    const taken = (await store.getMarks(added.map((mark) => mark.markId))).filter((mark) => mark.markSetId !== markSetId);
    if (taken.length > 0) throw new AppError('invalid', '이미 다른 벌에서 쓰는 표시 번호입니다');
    await store.putMarks(added);
    const read = [...new Set([...(set.readPages[viewing.sourceId] ?? []), ...readPages.filter((page) => viewing.pages.includes(page)), ...added.flatMap((mark) => (mark.anchor.kind === 'page' ? mark.anchor.parts.map((part) => part.page) : []))])].sort((a, b) => a - b);
    await store.putSet({ ...set, readPages: { ...set.readPages, [viewing.sourceId]: read } });
    if (failed.length > 0) call.finishAs('partial', failed[0]!.note ?? undefined);
    call.report({
      target: { uri: record.info.uri, sourceId: record.info.sourceId, snapshotId: null, anchor: added[0]?.anchor ?? null, label: record.info.title },
      items: added.map((mark) => ({ label: `${set.labels.find((label) => label.id === mark.labelId)!.name} · ${mark.quote.slice(0, 60)}`, target: { uri: record.info.uri, sourceId: mark.sourceId, snapshotId: null, anchor: mark.anchor, label: record.info.title }, status: 'done', note: mark.reason })),
    });
    return { marks: added, failed };
  },
});

registerAgentTool({
  id: 'marks.link',
  title: '잇고 무게 정하기',
  description: '마킹과 마킹 사이의 관계(근거, 어긋남, 옮긴 말, 고침, 조건, 반대)를 적고, 꼭 필요한지(key), 곁들임인지(side), 쓰지 않는지(unused) 정한다. 쓰지 않는 것도 지우지 않는다',
  input: { links: z.array(Link.omit({ state: true, linkId: true }).extend({ linkId: z.string().nullable().default(null) })).default([]), weights: z.record(MarkId, z.enum(['key', 'side', 'unused'])).default({}) },
  output: { links: z.array(Link), failed: z.array(CompareItem) },
  access: 'record',
  say: { doing: '마킹 잇는 중', done: ({ links }, { weights }) => [...(['key', 'side', 'unused'] as const).map((weight) => [WEIGHTS[weight], Object.values(weights).filter((value) => value === weight).length] as const), ['이은 것', links.length] as const].filter(([, count]) => count > 0).map(([name, count]) => `${name} ${count}`).join(' · ') || '바꾼 것 없음' },
  async run(accessor, { links: given, weights }, call) {
    const store = accessor.get(IMarkHostService);
    const markIds = [...new Set([...given.flatMap(({ from, to }) => [from, to]).flatMap((ref) => (ref.kind === 'mark' ? [ref.id] : [])), ...Object.keys(weights)])];
    const marks = new Map((await store.getMarks(markIds)).map((mark) => [mark.markId, mark]));
    await requireSources(accessor, call, [...new Set([...marks.values()].map((mark) => mark.sourceId))]);
    const missing = markIds.filter((id) => !marks.has(id));
    const links = given.filter(({ from, to }) => [from, to].every((ref) => ref.kind !== 'mark' || marks.has(ref.id))).map((link): Link => ({ ...link, linkId: link.linkId ?? createId('link'), state: 'ok' }));
    await store.putLinks(links);
    await store.putMarks([...marks.values()].flatMap((mark) => (weights[mark.markId] ? [{ ...mark, weight: weights[mark.markId]! }] : [])));
    return { links, failed: missing.map((id) => failedItem(id, '없는 마킹 번호입니다')) };
  },
});
const WEIGHTS = { key: '꼭 필요함', side: '곁들임', unused: '쓰지 않음' } as const;
