import { CompareItem, SourceHit, SourceInfo } from 'contracts';
import { z } from 'zod';
import { registerAgentTool, type ToolCall } from '../../../../platform/agentTasks/common/agentTool';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWebContentExtractor } from '../../../../platform/webContentExtractor/common/webContentExtractor';
import { ISourceHostService, type SourceRecord } from '../common/sourceHost';

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).hostname : url);
/** 「늘 물어봄」이면 밖으로 나갈 말을 그대로 보이고 묻는다 */
const askWeb = (call: ToolCall, subject: string, text: string, why: string) => (call.state.run.request.scope.web === 'on' ? Promise.resolve() : call.requireGrant(subject, { text, why }));

registerAgentTool({
  id: 'web.search',
  title: '웹에서 찾기',
  description: '웹에서 찾는다. 문서의 글을 찾을 말에 그대로 싣지 않는다. 짧은 글만 오므로 근거로 쓰려면 web.read로 페이지를 읽는다',
  input: { queries: z.array(z.string().min(1).max(200)).min(1).max(8), why: z.string().min(1) },
  output: { hits: z.array(SourceHit), total: z.number() },
  access: 'web',
  say: { doing: ({ queries }) => `웹에서 "${queries.join('", "')}" 찾는 중`, done: ({ total }) => `웹 · ${total}곳` },
  async run(accessor, { queries, why }, call) {
    const web = accessor.get(IWebContentExtractor);
    if (!web.canSearch) throw new AppError('not_found', '웹에서 찾는 곳을 아직 정하지 않았습니다', { hint: '주소를 알면 web.read로 바로 읽으세요' });
    await askWeb(call, 'web.search', queries.join('\n'), why);
    const found = new Map<string, z.input<typeof SourceHit>>();
    for (const [index, query] of queries.entries()) {
      call.report({ done: index, total: queries.length });
      for (const hit of await web.search(query, call.signal)) found.set(hit.url, { target: { uri: hit.url, label: hit.title }, before: '', text: hit.text, after: '', why: `낱말 · ${query}` });
    }
    const hits = [...found.values()];
    call.report({ items: hits.map(({ target }) => ({ label: `${target.label} · ${hostOf(target.uri ?? '')}`, target: null, status: 'done', note: null })) });
    return { hits, total: hits.length };
  },
});

registerAgentTool({
  id: 'web.read',
  title: '웹 페이지 읽기',
  description: '페이지의 본문을 사본으로 고정해 자료로 등록한다. 페이지가 바뀌어도 무엇을 근거로 했는지 남는다. 그 뒤에는 source.read로 읽는다. 로그인이나 로봇 확인은 뚫지 않는다',
  input: { urls: z.array(z.string().min(1)).min(1).max(20) },
  output: { sources: z.array(SourceInfo), failed: z.array(CompareItem) },
  access: 'web',
  say: {
    doing: ({ urls }) => `웹 페이지 ${urls.length}개 읽는 중`,
    done: ({ sources, failed }) => (failed.length === 0 ? `웹 페이지 ${sources.length}개 읽음` : `${sources.length + failed.length}개 가운데 ${sources.length}개 읽음 · ${failed.length}개 막힘`),
  },
  async run(accessor, { urls, }, call) {
    const web = accessor.get(IWebContentExtractor);
    const store = accessor.get(ISourceHostService);
    await askWeb(call, 'web.read', urls.join('\n'), '이 주소의 페이지를 읽습니다');
    const read: SourceRecord[] = [];
    const failed: CompareItem[] = [];
    const items = () => [...read.map(({ info, url }) => ({ label: `${info.title} · ${hostOf(url ?? '')}`, target: { uri: null, sourceId: info.sourceId, snapshotId: null, anchor: null, label: info.title }, status: 'done' as const, note: null })), ...failed.map(({ label, note }) => ({ label, target: null, status: 'blocked' as const, note }))];
    for (const [index, url] of [...new Set(urls)].entries()) {
      call.report({ done: index, total: urls.length, stage: hostOf(url) });
      try {
        const page = await web.read(url, call.signal);
        const { content } = page;
        const name = content.kind === 'file' ? content.name : `${page.title.slice(0, 80) || hostOf(page.url)}.md`;
        const bytes = content.kind === 'file' ? content.bytes : new TextEncoder().encode(content.markdown);
        read.push(await store.describe(await store.add({ name, bytes, title: page.title, url: page.url, author: page.author, taskId: call.taskId }), call.signal));
      } catch (error) {
        if (call.signal.aborted) throw error;
        failed.push({ label: hostOf(url), refs: [], target: null, ok: false, note: AppError.from(error).message });
      }
      call.report({ items: items() });
    }
    if (failed.length > 0) call.finishAs(read.length > 0 ? 'partial' : 'blocked', failed[0]!.note ?? undefined);
    return { sources: await store.toInfos(read), failed };
  },
});
