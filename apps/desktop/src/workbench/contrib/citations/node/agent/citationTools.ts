import { CitationId } from 'contracts';
import { z } from 'zod';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';
import { readSetting } from '../../../../../platform/settings/node/settingsStorageService';
import { IDatabase } from '../../../../../platform/storage/common/storage';
import { ICitationHostService } from '../citationHost';
import { citationLink } from '../../common/citationLinks';
import { CitationStyleSetting } from '../../common/citations';

/** 에이전트가 고르는 데 쓸 것만. 나머지 서지는 담을 때 우리가 채운다 */
const Found = z.object({ citationId: CitationId, title: z.string(), authors: z.string(), year: z.number().nullable(), venue: z.string().nullable(), abstract: z.string(), citedBy: z.number().nullable(), openAccess: z.boolean().nullable(), url: z.string().nullable() });

registerAgentTool({
  id: 'citation.search',
  title: '논문과 책 찾기',
  description: '학술 검색에서 논문과 책의 서지를 찾는다. 문서의 글을 찾을 말에 그대로 싣지 않는다. 서지를 지어내지 말고 여기서 받은 것만 인용한다. 초록만 오므로 주장의 근거로 쓰려면 원문을 web.read로 읽는다',
  input: { query: z.string().min(1).max(300), openAccessOnly: z.boolean().default(false), why: z.string().min(1) },
  output: { citations: z.array(Found), failed: z.array(z.string()) },
  access: 'web',
  feature: 'citations',
  say: { doing: ({ query }) => `논문에서 "${query}" 찾는 중`, done: ({ citations }, { query }) => `논문 "${query}" · ${citations.length}편` },
  async run(accessor, { query, openAccessOnly, why }, call) {
    if (call.state.run.request.scope.web !== 'on') await call.requireGrant('citation.search', { text: query, why });
    const { citations, failed } = await accessor.get(ICitationHostService).search({ query, openAccessOnly }, call.signal);
    call.report({ items: citations.map(({ title, year }) => ({ label: year === null ? title : `${title} · ${year}`, target: null, status: 'done', note: null })) });
    return {
      citations: citations.map(({ citationId, title, authors, year, venue, abstract, citedBy, openAccess, url }) => ({ citationId, title, authors: authors.map(({ family, given }) => `${given} ${family}`.trim()).join(', '), year, venue, abstract: abstract.slice(0, 1500), citedBy, openAccess, url })),
      failed: failed.map(({ provider, reason }) => `${provider}: ${reason}`),
    };
  },
});

registerAgentTool({
  id: 'citation.attach',
  title: '인용 담기',
  description: '찾은 서지를 작업 폴더에 담고, 본문에 적을 글을 준다. 받은 link를 고치지 말고 그대로 document의 고치기로 문장 끝에 넣는다. 그래야 눌러서 서지를 보고, 참고문헌에도 들어간다',
  input: { citationIds: z.array(CitationId).min(1).max(20) },
  output: { links: z.array(z.object({ citationId: CitationId, title: z.string(), link: z.string() })) },
  access: 'record',
  feature: 'citations',
  say: { doing: '인용 담는 중', done: ({ links }) => `인용 ${links.length}개 담음 · ${links[0]!.title}` },
  async run(accessor, { citationIds }) {
    const style = await readSetting(accessor.get(IDatabase), CitationStyleSetting);
    const citations = await accessor.get(ICitationHostService).attach([...new Set(citationIds)]);
    return { links: citations.map((citation) => ({ citationId: citation.citationId, title: citation.title, link: citationLink(citation, style) })) };
  },
});
