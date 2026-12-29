import type { Citation, CitationId } from 'contracts';
import type { CitationLink, InTextOptions } from '../contract/types';
import { shortName } from './names';
import { formatInText, formatReference, styleOf } from './styles';

/** 보이는 글 안의 `\[1\]`도 읽는다. 코드 울타리 안의 것은 뺀다 */
const LINK = /\[((?:\\.|\[[^\]\n]*\]|[^\]\\\n])*)\]\(<?#cite-([^\s()?>]+)(?:\?([^\s()>]*))?>?\)/g;
const HEADING = /^(#{1,6})[ \t]+(참고문헌|참고 문헌|References|Bibliography)[ \t]*$/im;
const ITEM = /^[-*+][ \t]+|^\d+[.)][ \t]+/;

function fences(markdown: string): { start: number; end: number }[] {
  return [...markdown.matchAll(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[^\n]*$|(?![\s\S]))/gm)].map(({ index, 0: text }) => ({ start: index, end: index + text.length }));
}
export function readCitationLinks(markdown: string): CitationLink[] {
  const code = fences(markdown);
  return [...markdown.matchAll(LINK)].flatMap((found) => {
    const { index: start, 0: all, 1: label, 2: id, 3: query } = found;
    if (code.some((block) => block.start <= start && start < block.end)) return [];
    const options = new Map((query ?? '').split('&').map((pair) => pair.split('=') as [string, string | undefined]));
    const page = options.get('page');
    return [{ citationId: decodeURIComponent(id!), start, end: start + all.length, label: label!.replace(/\\(.)/g, '$1'), narrative: options.has('narrative'), page: page ? decodeURIComponent(page) : null }];
  });
}
/** 본문에 넣을 인용 하나 */
export function citationLink(citation: Citation, styleId: string, options: InTextOptions = {}): string {
  const label = formatInText(citation, styleId, options).replace(/([\\[\]*_`])/g, '\\$1');
  const query = [options.narrative && 'narrative', options.page && `page=${encodeURIComponent(options.page)}`].filter(Boolean).join('&');
  return `[${label}](#cite-${encodeURIComponent(citation.citationId).replace(/[()]/g, escape)}${query && `?${query}`})`;
}
const escape = (letter: string): string => `%${letter.charCodeAt(0).toString(16)}`;

/** 인용한 차례의 번호 */
export function citedOrder(markdown: string): CitationId[] {
  return [...new Set(readCitationLinks(markdown).map((link) => link.citationId))];
}

/** 본문의 인용을 이 양식으로 다시 적고, 참고문헌이 있으면 함께 맞춘다. 모르는 번호는 건드리지 않는다 */
export function restyle(markdown: string, citations: ReadonlyMap<CitationId, Citation>, styleId: string): string {
  const numbers = new Map(citedOrder(markdown).filter((id) => citations.has(id)).map((id, index) => [id, index + 1]));
  let text = '';
  let from = 0;
  for (const link of readCitationLinks(markdown)) {
    const citation = citations.get(link.citationId);
    if (!citation) continue;
    text += markdown.slice(from, link.start) + citationLink(citation, styleId, { narrative: link.narrative, page: link.page, number: numbers.get(link.citationId) });
    from = link.end;
  }
  text += markdown.slice(from);
  return HEADING.test(text) ? writeReferences(text, citations, styleId) : text;
}

/** 「참고문헌」 목록을 본문에 맞춘다. 제목이 없으면 끝에 만든다 */
export function writeReferences(markdown: string, citations: ReadonlyMap<CitationId, Citation>, styleId: string): string {
  const style = styleOf(styleId);
  const cited = citedOrder(markdown).flatMap((id) => citations.get(id) ?? []);
  const nameOf = (citation: Citation) => (citation.authors[0] ? shortName(citation.authors[0]) : citation.title);
  if (style.order === 'name') cited.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ko') || (a.year ?? 0) - (b.year ?? 0));
  const items = cited.map((citation, index) => `- ${formatReference(citation, styleId, index + 1)}`);

  const heading = HEADING.exec(markdown);
  if (!heading) return items.length === 0 ? markdown : `${markdown.trimEnd()}\n\n## 참고문헌\n\n${items.join('\n')}\n`;
  const start = heading.index + heading[0].length;
  const next = new RegExp(`^#{1,${heading[1]!.length}}[ \\t]+`, 'm').exec(markdown.slice(start));
  const end = next ? start + next.index : markdown.length;
  // 우리가 적은 줄에는 서지의 제목이 있다. 그 밖의 줄은 사람이 더한 것이다
  const titles = [...citations.values()].map(({ title }) => bare(title));
  const kept = markdown.slice(start, end).split('\n').filter((line) => line.trim() !== '' && !(ITEM.test(line) && titles.some((title) => title !== '' && bare(line).includes(title))));
  const body = [...items, ...kept].join('\n');
  return `${markdown.slice(0, start)}\n\n${body}${body && '\n'}${next ? `\n${markdown.slice(end)}` : ''}`;
}
const bare = (text: string): string => text.replace(/[\s\\*_`[\]“”".,]/g, '').toLowerCase();
