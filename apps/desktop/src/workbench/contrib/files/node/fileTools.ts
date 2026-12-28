import { DocumentContent, SourceHit, Target, Uri } from 'contracts';
import { z } from 'zod';
import { baseName, parentOf, withoutExtension } from '../../../../base/common/path';
import { linkKey, linksIn } from '../../../../editor/common/documentLinks';
import { pageBlocks, readBlocks } from '../../../../editor/common/documentText';
import { isOutline } from '../../../../editor/common/editorRegistry';
import { registerAgentTool, type ToolCall } from '../../../../platform/agentTasks/common/agentTool';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { ISnapshotHostService } from '../../../../platform/snapshots/common/snapshots';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';

const PAGE = 50;
const BATCH = 40;
const MAX_HITS = 2000;
type Hit = z.output<typeof SourceHit>;
const hitAt = (uri: Uri, why: string, found: Partial<Hit> = {}): Hit => ({ target: { uri, sourceId: null, snapshotId: null, anchor: null, label: baseName(uri) }, heading: null, before: '', text: baseName(uri), after: parentOf(uri), why, ...found });

/** 볼 수 있는 파일. 폴더를 주지 않으면 맡긴 범위 */
async function visibleFiles(accessor: ServicesAccessor, call: ToolCall, within: readonly Uri[]): Promise<Uri[]> {
  for (const uri of within) call.scope.requireRead(uri);
  const { files } = accessor.get(IWorkspaceHostService).require();
  const roots = within.length > 0 ? within : call.scope.folders.length > 0 ? call.scope.folders : [''];
  const found = await Promise.all(
    roots.map(async (root) => {
      const entries = await files.listNames(root, { recursive: true }).catch(() => null);
      return entries ? entries.filter((entry) => entry.kind === 'file').map((entry) => entry.path) : [root];
    }),
  );
  return [...new Set(found.flat())].filter((uri) => call.scope.canRead(uri));
}

/** 글을 찾는다. 에이전트가 고친 문서는 그 사본에서 찾는다 */
async function searchText(accessor: ServicesAccessor, call: ToolCall, uris: readonly Uri[], text: string): Promise<Hit[]> {
  const files = accessor.get(IFileHostService);
  const snapshots = accessor.get(ISnapshotHostService);
  const held = new Set((await snapshots.list(call.taskId)).map(({ uri }) => uri));
  const read = async (uri: Uri) => (held.has(uri) ? ((await snapshots.latest(call.taskId, uri))?.content ?? null) : null);
  const readable = new Set(await files.listText());
  const wanted = uris.filter((uri) => readable.has(uri));
  const hits: Hit[] = [];
  let told = Date.now();
  for (let at = 0; at < wanted.length && hits.length < MAX_HITS; at += BATCH) {
    const { groups } = await files.search({ text, matchCase: false, limit: MAX_HITS - hits.length, within: wanted.slice(at, at + BATCH), read }, call.signal);
    for (const { uri, matches } of groups) {
      for (const { text: line, ranges } of matches) {
        for (const [start, end] of ranges) {
          const [before, exact, after] = [line.slice(0, start), line.slice(start, end), line.slice(end)];
          hits.push(hitAt(uri, `본문 · ${text}`, { target: { ...hitAt(uri, '').target, anchor: isOutline(uri) ? null : { kind: 'quote', exact, prefix: before.slice(-24), suffix: after.slice(0, 24) } }, before, text: exact, after }));
        }
      }
    }
    if (Date.now() - told > 1000) {
      told = Date.now();
      call.report({ done: Math.min(at + BATCH, wanted.length), total: wanted.length });
    }
  }
  return hits;
}

registerAgentTool({
  id: 'files.find',
  title: '폴더 보기와 문서 찾기',
  description: 'folder는 폴더 안의 것, name은 이름으로, text는 본문에서, linked는 그 문서가 잇거나 그 문서를 이은 문서. 더 있으면 next로 이어 본다. PDF와 그림의 글은 source.find로 찾는다',
  input: { how: z.enum(['folder', 'name', 'text', 'linked']), query: z.string(), within: z.array(Uri).default([]), next: z.string().nullable().default(null) },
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
      const uris = await visibleFiles(accessor, call, within);
      if (how === 'name') {
        const words = query.toLowerCase().split(/\s+/);
        hits = uris.filter((uri) => words.every((word) => uri.toLowerCase().includes(word))).sort((a, b) => a.length - b.length).map((uri) => hitAt(uri, '이름'));
      } else if (how === 'text') hits = await searchText(accessor, call, uris, query);
      else {
        call.scope.requireRead(query);
        const key = linkKey(query);
        const { content } = await accessor.get(ISnapshotHostService).read(call.taskId, query);
        const targets = new Set(linksIn(content).map(linkKey));
        const out = uris.filter((uri) => uri !== query && targets.has(linkKey(uri))).map((uri) => hitAt(uri, '이 문서가 이은 문서'));
        const back = (await searchText(accessor, call, uris.filter((uri) => uri !== query), withoutExtension(baseName(query)))).filter((hit) => linksIn(`${hit.before}${hit.text}${hit.after}`).some((link) => linkKey(link) === key));
        hits = [...out, ...back.map((hit) => ({ ...hit, why: '이 문서를 이은 문서' }))];
      }
    }
    const page = hits.slice(from, from + PAGE);
    call.report({ items: page.slice(0, 20).map((hit) => ({ label: hit.target.label, target: Target.parse(hit.target), status: 'done', note: how === 'text' ? `${hit.before}${hit.text}${hit.after}`.trim().slice(0, 80) : null })) });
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
    const { snapshot, content } = await accessor.get(ISnapshotHostService).read(call.taskId, uri);
    return { rules: { uri, snapshotId: snapshot.snapshotId, version: snapshot.version ?? '', ...pageBlocks(readBlocks(uri, content)) } };
  },
});
