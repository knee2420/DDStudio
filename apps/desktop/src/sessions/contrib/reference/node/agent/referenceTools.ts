import { Field, Shot, SourceId, SourceInfo, Target, type Uri } from 'contracts';
import { z } from 'zod';
import { baseName } from '../../../../../base/common/path';
import { readBlocks } from '../../../../../editor/common/documentText';
import { ensureMarkdownEngine } from '../../../../../editor/common/markdownEngine';
import { editorRegistry } from '../../../../../editor/common/editorRegistry';
import { registerAgentTool, type ToolCall } from '../../../../../platform/agentTasks/common/agentTool';
import { IDocumentCaptureService } from '../../../../../platform/capture/common/capture';
import { formatInfo } from '../../../../../platform/documentReader/common/documentReader';
import { IImageHostService } from '../../../../../platform/images/common/images';
import type { ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { INativeHost } from '../../../../../platform/native/common/nativeHost';
import { ISnapshotHostService } from '../../../../../platform/snapshots/common/snapshots';
import { captureSource } from '../../../../../workbench/contrib/sources/common/captureSource';
import { requireSource, requireSources } from '../../../../../workbench/contrib/sources/common/agent/sourceAccess';
import { ISourceHostService, targetOf, type SourceRecord } from '../../../../../workbench/contrib/sources/common/sourceHost';

const Look = z.enum(['whole', 'regions', 'zoom', 'style', 'parts', 'text', 'states']);
type Look = z.infer<typeof Look>;
const PIECE_NAMES = { sentence: '문장', cell: '표의 칸', figure: '그림', heading: '제목', unknown: '모름' } as const;
const COLORS = 6;
const TEXT = 4000;

interface Looked {
  shots: Shot[];
  found: Field[];
  /** 볼 수 없던 것 */
  missed: Look[];
}
const field = (name: string, value: string, target: Target | null = null): Field => ({ name, value, target, state: 'same' });
const styleOf = (accessor: ServicesAccessor, bytes: Uint8Array, shot: Shot): Field[] => [
  field('크기', `${shot.width}×${shot.height}`, shot.target),
  ...accessor.get(INativeHost).measureColors(bytes, COLORS).map(({ color, share }, index) => field(`색 ${index + 1}`, `${color} · ${Math.round(share * 100)}%`, shot.target)),
];
const countBy = (names: readonly string[]): Field[] => [...Map.groupBy(names, (name) => name)].map(([name, all]) => field(name, `${all.length}개`));

/** PDF와 그림. 쪽마다의 그림과 뜯어 둔 조각으로 본다 */
async function lookAtSource(accessor: ServicesAccessor, record: SourceRecord, target: Target, look: ReadonlySet<Look>, call: ToolCall): Promise<Looked> {
  const sources = accessor.get(ISourceHostService);
  const { shots, found, missed }: Looked = { shots: [], found: [], missed: [] };
  const page = target.anchor?.kind === 'page' ? target.anchor.parts[0]!.page : (record.range?.from ?? 1);
  const whole: Target['anchor'] = { kind: 'page', parts: [{ page, region: { x: 0, y: 0, width: 1, height: 1 } }] };
  if (look.has('whole')) shots.push(await captureSource(accessor, record, whole, 1200, call.signal));
  if (look.has('zoom')) {
    if (target.anchor?.kind !== 'page') throw new AppError('invalid', '크게 볼 자리가 있어야 합니다', { hint: 'target.anchor에 쪽과 네모를 적으세요' });
    shots.push(await captureSource(accessor, record, target.anchor, 1600, call.signal));
  }
  if (look.has('style')) {
    const shot = await captureSource(accessor, record, target.anchor?.kind === 'page' ? target.anchor : whole, 1200, call.signal);
    found.push(...styleOf(accessor, await accessor.get(IImageHostService).read(shot.imageId), shot));
  }
  if (look.has('regions') || look.has('parts') || look.has('text')) {
    await sources.ensurePages(record.info.sourceId, [page], call.signal);
    const pieces = await sources.pieces(record.info.sourceId, page);
    if (look.has('parts')) found.push(...countBy(pieces.map((piece) => PIECE_NAMES[piece.kind])), ...record.outline.slice(0, 40).map((item) => field(`제목 ${item.depth}`, item.title, targetOf(record, item.page))));
    // 표의 칸은 하나하나 말고 모아서 센다
    if (look.has('regions')) found.push(...pieces.filter((piece) => piece.kind === 'figure' || piece.kind === 'heading').map((piece) => field(PIECE_NAMES[piece.kind], piece.text.slice(0, 80), targetOf(record, page, piece.anchor))));
    if (look.has('text')) found.push(field('글', pieces.map((piece) => piece.text).join('\n').slice(0, TEXT), targetOf(record, page, whole)));
  }
  if (look.has('states')) missed.push('states');
  return { shots, found, missed };
}

/** 작업 폴더의 문서. 화면에 그려지는 모습으로 본다 */
async function lookAtDocument(accessor: ServicesAccessor, uri: Uri, target: Target, look: ReadonlySet<Look>, call: ToolCall): Promise<Looked> {
  await ensureMarkdownEngine();
  const { shots, found, missed }: Looked = { shots: [], found: [], missed: [] };
  const { content, width, snapshot } = await accessor.get(ISnapshotHostService).read(call.taskId, uri);
  const blocks = readBlocks(uri, content);
  const at = (nodeId: string): Target => ({ uri, sourceId: null, snapshotId: snapshot.snapshotId, anchor: { kind: 'node', nodeId, range: null }, label: baseName(uri) });
  if (look.has('whole') || look.has('zoom') || look.has('style')) {
    if (editorRegistry.forUri(uri)?.can.includes('capture')) {
      const nodeIds = target.anchor?.kind === 'node' ? [target.anchor.nodeId] : [];
      for (const { bytes, nodeIds: [first] } of await accessor.get(IDocumentCaptureService).capture({ uri, text: content, width: width || 760, nodeIds }, call.signal)) {
        const shot: Shot = { ...(await accessor.get(IImageHostService).save(bytes)), target: first === undefined ? { ...target, uri } : at(first) };
        if (look.has('whole') || look.has('zoom')) shots.push(shot);
        if (look.has('style')) found.push(...styleOf(accessor, bytes, shot));
      }
    } else missed.push(...(['whole', 'zoom', 'style'] as const).filter((each) => look.has(each)));
  }
  if (look.has('parts')) found.push(...countBy(blocks.map((block) => block.type)));
  if (look.has('regions')) found.push(...blocks.filter((block) => block.parentId === null).slice(0, 100).map((block) => field(block.type, block.text.slice(0, 80), at(block.nodeId))));
  if (look.has('text')) found.push(field('글', content.slice(0, TEXT)));
  if (look.has('states')) missed.push('states');
  return { shots, found, missed };
}

registerAgentTool({
  id: 'reference.look',
  title: '본보기 보기',
  description: 'whole은 전체 모습, zoom은 자리를 크게, style은 크기와 색을 잰 값, parts는 무엇이 몇 개인지, regions는 구역마다의 자리, text는 글. 한 번에 다 보지 말고 전체를 먼저 본 다음 필요한 것을 크게 본다. 결과를 견줄 때도 같은 방법으로 다시 본다',
  input: { target: Target, look: z.array(Look).min(1) },
  output: { source: SourceInfo, shots: z.array(Shot), found: z.array(Field) },
  access: 'read',
  target: ({ target }) => target,
  say: {
    doing: ({ target, look }) => `${target.label} · ${look.includes('zoom') ? '크게 ' : ''}보는 중`,
    done: ({ shots, found }) => [shots.length > 0 ? `그림 ${shots.length}장` : null, found.some((each) => each.name.startsWith('색 ')) ? `색 ${found.filter((each) => each.name.startsWith('색 ')).length}개` : null, found.some((each) => !each.name.startsWith('색 ')) ? `알아낸 것 ${found.filter((each) => !each.name.startsWith('색 ')).length}` : null].filter(Boolean).join(' · ') || '본 것이 없음',
  },
  async run(accessor, { target, look }, call) {
    const sources = accessor.get(ISourceHostService);
    const record = await sources.describe(await requireSource(accessor, call, target), call.signal);
    const wanted = new Set(look);
    const { uri } = record.info;
    let looked: Looked;
    if (formatInfo(record.info.format)?.can.includes('capture')) looked = await lookAtSource(accessor, record, target, wanted, call);
    else if (uri !== null) looked = await lookAtDocument(accessor, uri, target, wanted, call);
    else looked = await lookAtText(accessor, record, wanted, call);
    if (looked.missed.length > 0) call.finishAs('partial', `볼 수 없는 것: ${looked.missed.join(', ')}`);
    const [source] = await sources.toInfos([record]);
    return { source: source!, shots: looked.shots, found: looked.found };
  },
});

/** 들여온 글이나 웹 사본. 그림으로는 볼 수 없다 */
async function lookAtText(accessor: ServicesAccessor, record: SourceRecord, look: ReadonlySet<Look>, call: ToolCall): Promise<Looked> {
  const sources = accessor.get(ISourceHostService);
  const page = record.range?.from ?? 1;
  await sources.ensurePages(record.info.sourceId, [page], call.signal);
  const pieces = await sources.pieces(record.info.sourceId, page);
  return {
    shots: [],
    found: [
      ...(look.has('parts') ? countBy(pieces.map((piece) => PIECE_NAMES[piece.kind])) : []),
      ...(look.has('regions') ? pieces.filter((piece) => piece.kind === 'heading').map((piece) => field(PIECE_NAMES.heading, piece.text, targetOf(record, page, piece.anchor))) : []),
      ...(look.has('text') ? [field('글', pieces.map((piece) => piece.text).join('\n').slice(0, TEXT), targetOf(record, page))] : []),
    ],
    missed: (['whole', 'zoom', 'style', 'states'] as const).filter((each) => look.has(each)),
  };
}

registerAgentTool({
  id: 'reference.saveSummary',
  title: '본보기 정리 맡기기',
  description: '본보기에서 무엇을 따라 하고, 무엇을 버리고, 무엇을 모르는지. 만들기 전에 적고, 견줄 때 다시 본다',
  input: { sourceId: SourceId, follow: z.array(z.string()), drop: z.array(z.string()), unknown: z.array(z.string()) },
  output: { id: z.string() },
  access: 'record',
  say: { doing: '정리하는 중', done: (_, { follow, drop, unknown }) => `본보기 정리 · 따라 할 것 ${follow.length} · 버릴 것 ${drop.length}${unknown.length > 0 ? ` · 모르는 것 ${unknown.length}` : ''}` },
  async run(accessor, { sourceId, ...reference }, call) {
    await requireSources(accessor, call, [sourceId]);
    await accessor.get(ISourceHostService).update(sourceId, (record) => ({ ...record, reference }));
    accessor.get(ISourceHostService).notify('source', [{ kind: 'source', id: sourceId }]);
    return { id: sourceId };
  },
});
