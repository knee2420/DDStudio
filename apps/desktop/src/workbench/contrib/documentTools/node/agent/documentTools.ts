import { BatchId, BlockInspection, DocumentText, EditOperation, EditResult, FindHit, FindOptions, GuideItem, Shot, SnapshotId, Target, Uri, type TaskId } from 'contracts';
import { z } from 'zod';
import { baseName } from '../../../../../base/common/path';
import { Disposable } from '../../../../../base/common/lifecycle';
import { describeEditor, unknownNotations } from '../../../../../editor/common/agent/documentGuide';
import { headingBefore, inspectDocumentBlocks, readBlocks, readDocumentText, sectionOf } from '../../../../../editor/common/documentText';
import { requireNotExcluded, requireOnlyInside, requireSameWords, touchesAt } from '../../../../../editor/common/agent/editGuard';
import { applyOperations } from '../../../../../editor/common/editOperations';
import { editorRegistry, formatRegistry, isOutline } from '../../../../../editor/common/editorRegistry';
import { ensureMarkdownEngine } from '../../../../../editor/common/markdownEngine';
import { findInDocument, SKIPPED_TYPES } from '../../../../../editor/common/findInDocument';
import { approvalOf } from '../../../../../platform/agentTasks/common/agentPermissions';
import { ITaskHostService } from '../../../../../platform/agentTasks/common/agentTasks';
import { registerAgentTool, type ToolCall } from '../../../../../platform/agentTasks/common/agentTool';
import { IDocumentCaptureService } from '../../../../../platform/capture/common/capture';
import { IImageHostService } from '../../../../../platform/images/common/images';
import { registerSingleton } from '../../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier, type ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { ISnapshotHostService, type SnapshotText } from '../../../../../platform/snapshots/common/snapshots';
import { IAgentEditHostService } from '../../common/agent/agentEdit';

const targetOf = (uri: Uri, anchor: Target['anchor'] = null, label = baseName(uri)): Target => ({ uri, sourceId: null, snapshotId: null, anchor, label });

function requireDocument(uri: Uri): void {
  if (editorRegistry.forUri(uri)) return;
  throw new AppError('invalid', `문서가 아닙니다: ${uri}`, { hint: formatRegistry.forUri(uri) ? 'source.read로 여세요' : null });
}
async function open(accessor: ServicesAccessor, call: ToolCall, uri: Uri): Promise<SnapshotText> {
  requireDocument(uri);
  call.scope.requireRead(uri);
  return accessor.get(ISnapshotHostService).read(call.taskId, uri);
}

registerAgentTool({
  id: 'document.describe',
  title: '문서 안내서',
  description: '이 종류의 문서에 쓸 수 있는 블록과 표기, 옵션. 처음 고치기 전에 본다',
  input: { extension: z.string().min(1) },
  output: { items: z.array(GuideItem) },
  access: 'read',
  say: { doing: '쓸 수 있는 블록 확인하는 중', done: ({ items }) => `블록 ${items.length}가지 확인함` },
  run: async (_, { extension }) => {
    await ensureMarkdownEngine();
    return { items: [...describeEditor(extension)] };
  },
});

function resolveSectionIds(uri: Uri, content: string, target: Target | null): ReadonlySet<string> | null {
  if (!target?.anchor) return null;
  const ids = new Set(touchesAt(uri, content, target).map(({ nodeId }) => nodeId));
  if (ids.size === 0) throw new AppError('not_found', '그 자리를 문서에서 찾지 못했습니다', { hint: 'target을 비우고 문서 전체를 읽으세요' });
  return ids;
}

registerAgentTool({
  id: 'document.read',
  title: '문서 읽기',
  description: '문서의 원문 내용을 가볍게 읽는다. 내용 파악·요약·질문에 쓴다. target으로 제목이나 블록을 가리키면 그 구간만 읽는다. 수정할 블록의 nodeId나 표·컨테이너 구조가 필요할 때는 document.inspectBlocks를 쓴다',
  input: { uri: Uri, target: Target.nullable().default(null), next: z.string().nullable().default(null) },
  output: { content: DocumentText },
  access: 'read',
  target: ({ uri, target }) => target ?? targetOf(uri),
  say: { doing: ({ uri, target }) => `${target?.label ?? baseName(uri)} 읽는 중`, done: (_, { uri, target }) => `${target?.label ?? baseName(uri)} 읽음` },
  async run(accessor, { uri, target, next }, call) {
    await ensureMarkdownEngine();
    const { snapshot, content } = await open(accessor, call, uri);
    const sectionIds = resolveSectionIds(uri, content, target);
    return { content: { uri, snapshotId: snapshot.snapshotId, version: snapshot.version ?? '', ...readDocumentText(uri, content, sectionIds, next) } };
  },
});

registerAgentTool({
  id: 'document.inspectBlocks',
  title: '블록 구조 살펴보기',
  description: '문서를 편집기 블록(nodeId, type, parentId, options)으로 정밀 조회한다. 수정할 블록의 nodeId가 필요하거나 표·콜아웃·다단·탭·토글·각주·중첩 목록처럼 구조가 헷갈릴 때 types·parentId·query·target·includeText로 필요한 블록만 골라 본다',
  input: {
    uri: Uri,
    target: Target.nullable().default(null),
    types: z.array(z.string()).default([]),
    parentId: z.string().nullable().default(null),
    query: z.string().nullable().default(null),
    includeText: z.boolean().default(true),
    next: z.string().nullable().default(null),
  },
  output: { content: BlockInspection },
  access: 'read',
  target: ({ uri, target }) => target ?? targetOf(uri),
  say: {
    doing: ({ uri, target }) => `${target?.label ?? baseName(uri)} 블록 구조 확인 중`,
    done: ({ content }) => `블록 ${content.blocks.length}/${content.totalBlocks}개 확인함`,
  },
  async run(accessor, { uri, target, types, parentId, query, includeText, next }, call) {
    await ensureMarkdownEngine();
    const { snapshot, content } = await open(accessor, call, uri);
    const sectionIds = resolveSectionIds(uri, content, target);
    return {
      content: {
        uri,
        snapshotId: snapshot.snapshotId,
        version: snapshot.version ?? '',
        ...inspectDocumentBlocks(uri, content, { sectionIds, types, parentId, query, includeText, next }),
      },
    };
  },
});

/** 찾은 것을 기억해, 고칠 때 건너뛴 곳을 함께 보인다 */
const IFoundHits = createServiceIdentifier<FoundHits>('foundHits');
class FoundHits extends Disposable {
  private readonly found = new Map<TaskId, Map<SnapshotId, FindHit[]>>();
  constructor(tasks: ITaskHostService) {
    super();
    this.register(tasks.onDidEnd(({ taskId }) => this.found.delete(taskId)));
  }
  add(taskId: TaskId, snapshotId: SnapshotId, hits: readonly FindHit[]): void {
    const own = this.found.get(taskId) ?? new Map<SnapshotId, FindHit[]>();
    this.found.set(taskId, own.set(snapshotId, [...(own.get(snapshotId) ?? []).filter((old) => !hits.some((hit) => hit.hitId === old.hitId)), ...hits]));
  }
  /** 새 글을 만들어 두었는데 이번에 바꾸지 않은 자리 */
  skipped(taskId: TaskId, snapshotId: SnapshotId, operations: readonly EditOperation[]): FindHit[] {
    const changed = (hit: FindHit) => operations.some((operation) => operation.op === 'replaceText' && hit.target.anchor?.kind === 'node' && operation.nodeId === hit.target.anchor.nodeId && operation.find === hit.text && operation.nth === hit.nth);
    return (this.found.get(taskId)?.get(snapshotId) ?? []).filter((hit) => hit.replacement !== null && !changed(hit));
  }
}
registerSingleton(IFoundHits, FoundHits, [ITaskHostService]);

registerAgentTool({
  id: 'document.find',
  title: '문서에서 모두 찾기',
  description: '문서 전체에서 찾아 바꿀 곳(change), 건너뛸 곳(skip), 애매한 곳(unsure)으로 갈라 준다. 바꿀 말을 주면 조사까지 맞춘 새 글(replacement)이 온다. 바꿀 때는 찾은 자리마다 replaceText{nodeId, find: text, replace: replacement, nth}로 보낸다',
  input: { uri: Uri, within: z.array(Target).default([]), find: FindOptions, skip: z.array(z.string()).default([]) },
  output: { snapshotId: SnapshotId, hits: z.array(FindHit), counts: z.record(z.string(), z.number()), safe: z.boolean() },
  access: 'read',
  target: ({ uri }) => targetOf(uri),
  say: { doing: ({ find }) => `"${find.text}" 찾는 중`, done: ({ hits, counts }) => `찾음 ${hits.length}곳 · 바꿀 곳 ${counts['change']} · 건너뜀 ${counts['skip']} · 애매함 ${counts['unsure']}` },
  async run(accessor, { uri, within, find, skip }, call) {
    if (find.text === '') throw new AppError('invalid', '찾을 말이 비어 있습니다');
    await ensureMarkdownEngine();
    const { snapshot, content } = await open(accessor, call, uri);
    const chosen = within.length === 0 ? null : new Set(sectionOf(uri, readBlocks(uri, content), new Set(within.flatMap((target) => touchesAt(uri, content, target).map(({ nodeId }) => nodeId)))).map(({ nodeId }) => nodeId));
    const hits = findInDocument(uri, content, find, { skip: skip.length > 0 ? skip : SKIPPED_TYPES, within: chosen });
    accessor.get(IFoundHits).add(call.taskId, snapshot.snapshotId, hits);
    const count = (group: FindHit['group']) => hits.filter((hit) => hit.group === group).length;
    const unknown = unknownNotations(content);
    if (unknown.length > 0) call.finishAs('partial', `편집기가 모르는 표기가 있습니다: ${unknown.join(', ')}`);
    call.report({ items: hits.slice(0, 50).map((hit) => ({ label: `${hit.before}${hit.text}${hit.after}`.trim(), target: hit.target, status: hit.group === 'change' ? 'done' : 'skipped', note: hit.reason })) });
    return { snapshotId: snapshot.snapshotId, hits, counts: { change: count('change'), skip: count('skip'), unsure: count('unsure') }, safe: unknown.length === 0 };
  },
});

const EDIT_INPUT = {
  uri: Uri,
  snapshotId: SnapshotId,
  batchId: BatchId,
  mode: z.enum(['format', 'text']).default('text'),
  as: z.enum(['edit', 'suggestion']).default('edit'),
  reason: z.string().min(1),
  operations: z.array(EditOperation).min(1),
};
const EDIT_OUTPUT = { result: EditResult, /** 고친 글이 든 사본. 이어서 고칠 때 쓴다 */ snapshotId: SnapshotId };
type EditInput = z.output<z.ZodObject<typeof EDIT_INPUT>>;

/** 종류마다의 개수: `insert:2 setProperty:3` */
function tallyOf(kinds: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts].map(([kind, count]) => `${kind}:${count}`).join(' ');
}
const gaugeEdit = ({ operations }: EditInput) => {
  const changes = operations.flatMap((operation) => (operation.op === 'editTable' ? operation.changes.map(({ action }) => action) : []));
  return { operations: operations.length, operation_kinds: tallyOf(operations.map(({ op }) => op)), ...(changes.length > 0 && { table_changes: tallyOf(changes) }) };
};

async function edit(accessor: ServicesAccessor, input: EditInput, call: ToolCall): Promise<z.input<z.ZodObject<typeof EDIT_OUTPUT>>> {
  const { uri, snapshotId, operations, as, mode } = input;
  const { scope, state } = call;
  requireDocument(uri);
  await ensureMarkdownEngine();
  scope.requireEdit(uri, { onlyAdds: as === 'suggestion' || operations.every(({ op }) => op === 'addFootnote') });
  const allowed = editorRegistry.forUri(uri)!.operations;
  const index = operations.findIndex(({ op }) => !allowed.includes(op));
  if (index >= 0) throw new AppError('invalid', `이 문서에서는 쓸 수 없는 일입니다: ${operations[index]!.op}`, { index, hint: `쓸 수 있는 것: ${allowed.join(', ')}` });

  const snapshots = accessor.get(ISnapshotHostService);
  const { snapshot, content: base } = await snapshots.get(snapshotId);
  if (snapshot.taskId !== call.taskId || snapshot.uri !== uri) throw new AppError('invalid', '이 문서의 사본이 아닙니다', { hint: 'document.read 또는 document.inspectBlocks로 받은 snapshotId를 쓰세요' });
  const latest = await snapshots.latest(call.taskId, uri);
  if (latest && latest.content !== base) throw new AppError('text_changed', '이 사본 뒤에 문서를 이미 고쳤습니다', { retryable: true, hint: `새 사본(${latest.snapshot.snapshotId})으로 다시 읽으세요` });

  requireNotExcluded(uri, base, operations, scope.excludedIn(uri));
  const after = applyOperations(uri, base, operations);
  if (mode === 'format') requireSameWords(uri, base, after);
  const targets = scope.editTargets(uri);
  if (targets) requireOnlyInside(uri, (await snapshots.first(call.taskId, uri)).content, base, after, targets);

  const { result, snapshot: next } = await accessor.get(IAgentEditHostService).apply(
    {
      request: { taskId: call.taskId, agentId: call.agentId, batchId: input.batchId, uri, snapshotId, mode, as, reason: input.reason, operations },
      base,
      after,
      keep: approvalOf(state.run.request) === 'immediate',
      skipped: accessor.get(IFoundHits).skipped(call.taskId, snapshotId, operations),
    },
    call.signal,
  );
  const items = result.hunks.slice(0, 50).map((hunk) => ({ label: hunk.target.label, target: hunk.target, status: 'done' as const, note: hunk.after.slice(0, 80) }));
  call.report({ items });
  if (result.suggested > 0) call.finishAs('partial', `사람이 먼저 고친 ${result.suggested}곳은 바꾸지 않았습니다`);
  return { result, snapshotId: next.snapshotId };
}
const sayDone = (unit: string) => ({ result }: { result: EditResult }, { as }: EditInput) => (as === 'suggestion' ? `제안 ${result.hunks.length}개 붙임` : `${result.hunks.length}${unit} 바꿈${result.hunks.some((hunk) => hunk.status === 'waiting') ? ' · 승인 대기' : ''}`);

registerAgentTool({
  id: 'document.applyBlocks',
  title: '블록으로 고치기',
  description: '문서를 고친다. 사람이 승인하기 전에는 파일에 들어가지 않는다. 할 일은 모두 되거나 모두 안 된다. 블록 번호는 document.inspectBlocks로 받은 snapshotId 기준이며, 이어서 고칠 때는 필요한 블록만 다시 조회한다',
  input: EDIT_INPUT,
  output: EDIT_OUTPUT,
  access: 'edit',
  target: ({ uri }) => targetOf(uri),
  say: { doing: ({ operations }) => `바꾸는 중 · ${operations.length}곳`, done: sayDone('곳') },
  gauge: gaugeEdit,
  async run(accessor, input, call) {
    if (isOutline(input.uri)) throw new AppError('invalid', '아웃라인 문서입니다', { hint: 'document.applyNodes를 쓰세요' });
    return edit(accessor, input, call);
  },
});
registerAgentTool({
  id: 'document.applyNodes',
  title: '줄로 고치기',
  description: '아웃라인을 고친다. 줄 번호는 고쳐도 그대로다. 옮기면 딸린 줄도 함께 간다',
  input: EDIT_INPUT,
  output: EDIT_OUTPUT,
  access: 'edit',
  target: ({ uri }) => targetOf(uri),
  say: { doing: ({ operations }) => `줄 고치는 중 · ${operations.length}가지`, done: sayDone('줄') },
  gauge: gaugeEdit,
  async run(accessor, input, call) {
    if (!isOutline(input.uri)) throw new AppError('invalid', '아웃라인이 아닙니다', { hint: 'document.applyBlocks를 쓰세요' });
    return edit(accessor, input, call);
  },
});

registerAgentTool({
  id: 'document.capture',
  title: '고친 모습 찍기',
  description: '문서를 그려서 그림으로 본다. 사람이 보던 화면은 그대로다. nodeIds를 비우면 고친 곳과 그 둘레, 고친 곳이 없으면 맨 앞',
  input: { uri: Uri, nodeIds: z.array(z.string()).default([]) },
  output: { shots: z.array(Shot) },
  access: 'read',
  target: ({ uri }) => targetOf(uri),
  say: { doing: '고친 모습 확인하는 중', done: ({ shots }) => `고친 모습 봄${shots.length > 1 ? ` · ${shots.length}곳` : ''}` },
  async run(accessor, { uri, nodeIds }, call) {
    if (!editorRegistry.forUri(uri)?.can.includes('capture')) throw new AppError('invalid', '그림으로 볼 수 없는 문서입니다', { hint: 'document.read로 읽으세요' });
    const { snapshot, content, width } = await open(accessor, call, uri);
    const blocks = readBlocks(uri, content);
    const missing = nodeIds.find((id) => !blocks.some((block) => block.nodeId === id));
    if (missing !== undefined) throw new AppError('not_found', `없는 블록입니다: ${missing}`);
    let wanted = nodeIds;
    if (wanted.length === 0) {
      const first = new Set(readBlocks(uri, (await accessor.get(ISnapshotHostService).first(call.taskId, uri)).content).map(({ nodeId }) => nodeId));
      wanted = blocks.filter((block) => !first.has(block.nodeId)).map(({ nodeId }) => nodeId);
    }
    const shots = await accessor.get(IDocumentCaptureService).capture({ uri, text: content, width: width ?? 760, nodeIds: wanted.slice(0, 40) }, call.signal);
    return {
      shots: await Promise.all(
        shots.map(async ({ nodeIds: own, bytes }) => {
          const [first] = own;
          return { ...(await accessor.get(IImageHostService).save(bytes)), target: { ...targetOf(uri, first === undefined ? null : { kind: 'node', nodeId: first, range: null }, (first !== undefined && headingBefore(blocks, first)) || baseName(uri)), snapshotId: snapshot.snapshotId } };
        }),
      ),
    };
  },
});
