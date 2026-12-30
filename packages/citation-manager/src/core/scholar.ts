import type { Citation, NewCitation, ScholarFound, ScholarProvider, ScholarQuery } from '../contract/types';
import { createCitations, uniqueCitations, type CitationsOptions } from './citations';
import { parseName } from './names';

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : {});
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : typeof value === 'number' ? String(value) : null);
const number = (value: unknown): number | null => (typeof value === 'number' ? value : null);
const pages = (first: string | null, last: string | null): string | null => (first && last && first !== last ? `${first}–${last}` : first);

/** 낱말마다 나온 자리로 온 초록을 글로 */
function abstractOf(index: unknown): string {
  const words: string[] = [];
  for (const [word, places] of Object.entries(object(index))) for (const at of array(places)) if (typeof at === 'number' && at < 5000) words[at] = word;
  return words.filter((word) => word !== undefined).join(' ');
}

export const openAlex: ScholarProvider = {
  id: 'openalex',
  title: 'OpenAlex',
  url: ({ query, max, openAccessOnly }) => `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${max}${openAccessOnly ? '&filter=is_oa:true' : ''}`,
  read: (answer) =>
    array(object(answer)['results']).flatMap((item): NewCitation[] => {
      const work = object(item);
      const title = text(work['display_name']) ?? text(work['title']);
      if (!title) return [];
      const biblio = object(work['biblio']);
      const access = object(work['open_access']);
      const type = text(work['type']) ?? '';
      return [{
        title, origin: 'search', kind: type === 'book' ? 'book' : type === 'report' || type === 'dissertation' ? 'report' : 'article',
        authors: array(work['authorships']).flatMap((each) => text(object(object(each)['author'])['display_name']) ?? []).map(parseName),
        year: number(work['publication_year']), venue: text(object(object(work['primary_location'])['source'])['display_name']), volume: text(biblio['volume']), issue: text(biblio['issue']), pages: pages(text(biblio['first_page']), text(biblio['last_page'])),
        doi: text(work['doi']), url: text(access['oa_url']) ?? text(object(work['primary_location'])['landing_page_url']), abstract: abstractOf(work['abstract_inverted_index']), citedBy: number(work['cited_by_count']), openAccess: typeof access['is_oa'] === 'boolean' ? access['is_oa'] : null,
      }];
    }),
};
export const crossref: ScholarProvider = {
  id: 'crossref',
  title: 'Crossref',
  url: ({ query, max }) => `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=${max}`,
  read: (answer) =>
    array(object(object(answer)['message'])['items']).flatMap((item): NewCitation[] => {
      const work = object(item);
      const title = text(array(work['title'])[0]);
      if (!title) return [];
      const type = text(work['type']) ?? '';
      const page = text(work['page']);
      return [{
        title, origin: 'search', kind: /book|monograph/.test(type) && type !== 'book-chapter' ? 'book' : /report|dissertation/.test(type) ? 'report' : 'article',
        authors: array(work['author']).map(object).flatMap((author) => { const family = text(author['family']) ?? text(author['name']); return family ? [{ family, given: text(author['given']) ?? '' }] : []; }),
        year: number(array(array(object(work['issued'])['date-parts'])[0])[0]), venue: text(array(work['container-title'])[0]) ?? text(work['publisher']), volume: text(work['volume']), issue: text(work['issue']), pages: page, doi: text(work['DOI']), url: text(work['URL']),
        abstract: (text(work['abstract']) ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), citedBy: number(work['is-referenced-by-count']), openAccess: null,
      }];
    }),
};

export interface ScholarOptions<C extends Citation> extends CitationsOptions<C> {
  providers: readonly ScholarProvider[];
  /** 앱이 주는 인터넷. 답의 JSON을 돌려준다 */
  fetchJson(url: string, signal?: AbortSignal): Promise<unknown>;
}
/** 여러 곳에 함께 묻고 같은 것은 하나로. 한 곳이 답하지 않아도 나머지로 답한다 */
export function createScholarSearch<C extends Citation = Citation>({ providers, fetchJson, ...options }: ScholarOptions<C>) {
  const { create } = createCitations<C>(options);
  return {
    async search({ signal, max = 20, openAccessOnly = false, query }: Partial<ScholarQuery> & { query: string; signal?: AbortSignal }): Promise<ScholarFound<C>> {
      const wanted = query.trim();
      if (wanted === '') return { citations: [], failed: [] };
      const answers = await Promise.allSettled(providers.map(async (provider) => provider.read(await fetchJson(provider.url({ query: wanted, max, openAccessOnly }), signal))));
      signal?.throwIfAborted();
      const failed = answers.flatMap((answer, index) => (answer.status === 'rejected' ? [{ provider: providers[index]!.title, reason: answer.reason instanceof Error ? answer.reason.message : String(answer.reason) }] : []));
      const lists = answers.map((answer) => (answer.status === 'fulfilled' ? answer.value : []));
      // 한 곳의 것만 앞에 몰리지 않게 번갈아 놓는다
      const mixed = Array.from({ length: Math.max(0, ...lists.map((list) => list.length)) }, (_, at) => lists.flatMap((list) => list[at] ?? [])).flat();
      const citations = uniqueCitations(mixed.map((found) => create(found as NewCitation<C>))).filter((citation) => !openAccessOnly || citation.openAccess === true);
      return { citations: citations.slice(0, max), failed };
    },
  };
}
