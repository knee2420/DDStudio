import { DocumentContent, SourceHit, Target, Uri } from 'contracts';
import type { LineMatch } from 'search-index';
import { z } from 'zod';
import { baseName, isInside, parentOf } from '../../../../../base/common/path';
import { pageBlocks, readBlocks } from '../../../../../editor/common/documentText';
import { ensureMarkdownEngine } from '../../../../../editor/common/markdownEngine';
import { isOutline } from '../../../../../editor/common/editorRegistry';
import { toReadable } from '../../../../../editor/common/textExtractors';
import { registerAgentTool, type ToolCall } from '../../../../../platform/agentTasks/common/agentTool';
import type { ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { ISnapshotHostService } from '../../../../../platform/snapshots/common/snapshots';
import { IWorkspaceHostService } from '../../../../../platform/workspaces/common/workspaces';
import { ISearchIndexHostService } from '../../../../services/searchIndex/node/searchIndexHostService';

const PAGE = 50;
const MAX_HITS = 2000;
type Hit = z.output<typeof SourceHit>;
const hitAt = (uri: Uri, why: string, found: Partial<Hit> = {}): Hit => ({ target: { uri, sourceId: null, snapshotId: null, anchor: null, label: baseName(uri) }, heading: null, before: '', text: baseName(uri), after: parentOf(uri), why, ...found });

/** 볼 수 있는 파일인지. 폴더를 주지 않으면 맡긴 범위 */
function visibleTo(call: ToolCall, within: readonly Uri[]): (uri: Uri) => boolean {
  for (const uri of within) call.scope.requireRead(uri);
  return (uri) => (within.length === 0 || within.some((folder) => isInside(uri, folder))) && call.scope.canRead(uri);
}

/** 이 일이 사본으로 보고 있는 문서. 색인은 파일의 글만 안다 */
async function copiesOf(accessor: ServicesAccessor, { taskId }: ToolCall, accepts: (uri: Uri) => boolean): Promise<Map<Uri, string>> {
  const snapshots = accessor.get(ISnapshotHostService);
  const uris = new Set((await snapshots.list(taskId)).map(({ uri }) => uri).filter(accepts));
  const found = await Promise.all([...uris].map(async (uri) => [uri, (await snapshots.latest(taskId, uri))?.content ?? null] as const));
  return new Map(found.flatMap(([uri, content]) => (content === null ? [] : [[uri, content]])));
}

const hitsOf = (uri: Uri, why: string, places: readonly (LineMatch & { heading?: string | null })[]): Hit[] =>
  places.map((place) => toReadable(uri, place)).flatMap(({ text: line, ranges, heading = null }) =>
    ranges.map(([start, end]) => {
      const [before, exact, after] = [line.slice(0, start), line.slice(start, end), line.slice(end)];
      return hitAt(uri, why, { target: { ...hitAt(uri, '').target, anchor: isOutline(uri) ? null : { kind: 'quote', exact, prefix: before.slice(-24), suffix: after.slice(0, 24) } }, heading, before, text: exact, after });
    }),
  );

registerAgentTool({
  id: 'files.find',
  title: '폴더 보기와 문서 찾기',
  description: 'folder는 폴더 안의 것, name은 이름으로, text는 본문에서, linked는 그 문서가 잇거나 그 문서를 이은 문서(query는 문서의 경로), tag는 그 태그가 붙은 문서. 더 있으면 next로 이어 본다. PDF와 그림의 글은 source.find로 찾는다',
  input: { how: z.enum(['folder', 'name', 'text', 'linked', 'tag']), query: z.string(), within: z.array(Uri).default([]), next: z.string().nullable().default(null) },
  output: { hits: z.array(SourceHit), total: z.number(), next: z.string().nullable() },
  access: 'read',
  say: {
    doing: ({ how, query, within }) => (how === 'folder' ? `${query || within[0] || '작업 폴더'} 보는 중` : `"${query}" 찾는 중${within.length > 0 ? ` · ${within.map((uri) => baseName(uri)).join(', ')}` : ''}`),
    done: ({ hits, total }, { how, query, within }) => (how === 'folder' ? `${query || within[0] || '작업 폴더'} · ${total}개` : how === 'text' ? `"${query}" · 문서 ${new Set(hits.map((hit) => hit.target.uri)).size}개에서 ${total}곳` : `"${query}" · ${total}개`),
  },
  async run(accessor, { how, query, within, next }, call) {
    const from = next === null ? 0 : Number(/^at:(\d+)$/.exec(next)?.[1] ?? Number.NaN);
    if (Number.isNaN(from)) throw new AppError('invalid', '이어 볼 자리가 맞지 않습니다');
    if (how !== 'folder' && query.trim() === '') throw new AppError('invalid', '찾을 말이 비어 있습니다');
    let hits: Hit[];
    if (how === 'folder') {
      const folder = query || within[0] || '';
      if (folder !== '') call.scope.requireRead(folder);
      const entries = await accessor.get(IWorkspaceHostService).require().files.listNames(folder).catch((error: unknown) => {
        throw new AppError('not_found', `없는 폴더입니다: ${folder}`, { cause: error });
      });
      const reachable = (path: Uri) => call.scope.canRead(path) || call.scope.folders.some((allowed) => allowed.startsWith(`${path}/`));
      hits = entries.filter((entry) => reachable(entry.path)).map((entry) => hitAt(entry.path, entry.kind === 'directory' ? '폴더' : '파일', { after: '' }));
    } else {
      const accepts = visibleTo(call, within);
      const index = accessor.get(ISearchIndexHostService).current;
      if (how === 'name') {
        const words = query.toLowerCase().split(/\s+/);
        const uris = (await accessor.get(IWorkspaceHostService).require().files.listNames('', { recursive: true })).filter((entry) => entry.kind === 'file').map((entry) => entry.path);
        hits = uris.filter((uri) => accepts(uri) && words.every((word) => uri.toLowerCase().includes(word))).sort((a, b) => a.length - b.length).map((uri) => hitAt(uri, '이름'));
      } else if (how === 'text') {
        const { groups } = await index.search({ text: query, matchCase: false, limit: MAX_HITS, accepts, texts: await copiesOf(accessor, call, accepts) }, call.signal);
        hits = groups.flatMap(({ path, matches }) => hitsOf(path, `본문 · ${query}`, matches));
      } else if (how === 'tag') hits = (await index.tagged(query)).filter(accepts).map((uri) => hitAt(uri, `태그 · ${query}`));
      else {
        call.scope.requireRead(query);
        const { content } = await accessor.get(ISnapshotHostService).read(call.taskId, query);
        const out = new Set((await index.links(query, { text: content })).flatMap(({ path }) => (path !== null && path !== query && accepts(path) ? [path] : [])));
        const back = (await index.backlinks(query, { texts: await copiesOf(accessor, call, accepts) })).filter(({ path }) => accepts(path));
        hits = [...[...out].map((uri) => hitAt(uri, '이 문서가 이은 문서')), ...back.flatMap(({ path, places }) => hitsOf(path, '이 문서를 이은 문서', places))];
      }
    }
    const page = hits.slice(from, from + PAGE);
    call.report({ items: page.slice(0, 20).map((hit) => ({ label: hit.target.label, target: Target.parse(hit.target), status: 'done', note: how === 'text' || hit.target.anchor !== null ? `${hit.before}${hit.text}${hit.after}`.trim().slice(0, 80) : null })) });
    if (hits.length >= MAX_HITS) call.finishAs('partial', `${MAX_HITS}곳까지만 보았습니다`);
    return { hits: page, total: hits.length, next: from + PAGE < hits.length ? `at:${from + PAGE}` : null };
  },
});
/** 작업 폴더의 맨 위에서, 앞의 것부터 찾는다 */
const RULES = ['AGENT.md', 'AGENTS.md', '약속.md'];
registerAgentTool({
  id: 'workspace.readRules',
  title: '작업 폴더의 약속 읽기',
  description: `말투와 규칙을 적어 둔 문서(${RULES.join(', ')}). 일을 시작할 때 한 번 읽는다`,
  input: {},
  output: { rules: DocumentContent.nullable() },
  access: 'read',
  say: { doing: '이 폴더의 약속 읽는 중', done: ({ rules }) => (rules ? '약속 읽음' : '정해 둔 약속 없음') },
  async run(accessor, _, call) {
    const names = (await accessor.get(IWorkspaceHostService).require().files.listNames('')).filter((entry) => entry.kind === 'file').map((entry) => entry.path);
    const uri = RULES.flatMap((rule) => names.find((name) => name.toLowerCase() === rule.toLowerCase()) ?? [])[0];
    if (uri === undefined) return { rules: null };
    await ensureMarkdownEngine();
    const { snapshot, content } = await accessor.get(ISnapshotHostService).read(call.taskId, uri);
    return { rules: { uri, snapshotId: snapshot.snapshotId, version: snapshot.version ?? '', ...pageBlocks(readBlocks(uri, content)) } };
  },
});
