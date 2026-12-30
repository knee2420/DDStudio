import type { Citation, CitationStyle, InTextOptions } from '../contract/types';
import { familyFirst, givenFirst, initials, isEastern, shortName } from './names';

const korean = ({ authors, title }: Citation): boolean => (authors[0] ? isEastern(authors[0]) && /[가-힣]/.test(authors[0].family) : /[가-힣]/.test(title));
const yearOf = (citation: Citation): string => (citation.year === null ? (korean(citation) ? '연도 미상' : 'n.d.') : String(citation.year));
/** 링크나 굵은 글로 읽히지 않게 */
const plain = (text: string): string => text.replace(/([\\`*_[\]])/g, '\\$1');
const linkOf = ({ doi, url }: Citation): string | null => (doi ? `https://doi.org/${doi}` : url);
const italic = (text: string | null): string | null => (text ? `*${plain(text)}*` : null);
const sentence = (...parts: (string | null | false)[]): string => {
  let text = '';
  for (const part of parts) if (part) text += `${text ? ' ' : ''}${/[.?!]["”]?$|^https?:/.test(part) ? part : `${part}.`}`;
  return text;
};
const list = (names: string[], last: string): string => (names.length < 2 ? (names[0] ?? '') : names.length === 2 ? names.join(last.replace(/^,/, '')) : `${names.slice(0, -1).join(', ')}${last}${names.at(-1)}`);
const isWhole = ({ kind }: Citation): boolean => kind === 'book' || kind === 'report';

/** 지은이가 없으면 제목의 앞부분으로 가리킨다 */
function who(citation: Citation, joiner: string, most: number): string {
  const { authors, title } = citation;
  if (authors.length === 0) return title.length > 30 ? `${title.slice(0, 30).trimEnd()}…` : title;
  const names = authors.map(shortName);
  if (names.length > most) return `${names[0]}${korean(citation) ? ' 외' : ' et al.'}`;
  return list(names, korean(citation) ? '·' : joiner);
}
const authorYear = (joiner: { paren: string; narrative: string }, most: number, separator: string, page: (page: string) => string) => (citation: Citation, options: InTextOptions): string => {
  const at = options.page ? page(options.page) : '';
  return options.narrative ? `${who(citation, joiner.narrative, most)} (${yearOf(citation)}${at})` : `(${who(citation, joiner.paren, most)}${separator}${yearOf(citation)}${at})`;
};

const apa: CitationStyle = {
  id: 'apa',
  title: 'APA (7판)',
  order: 'name',
  inText: authorYear({ paren: ' & ', narrative: ' and ' }, 2, ', ', (page) => `, p. ${page}`),
  reference(citation) {
    const { authors, title, venue, volume, issue, pages } = citation;
    const names = list(authors.slice(0, 20).map((author) => familyFirst(author, initials(author.given))), korean(citation) ? ', ' : ', & ').replace(/^([^,]+, [^,&]+) & /, '$1, & ');
    const place = isWhole(citation) ? venue && plain(venue) : venue && `${italic(venue)}${volume ? `, *${volume}*` : ''}${issue ? `(${issue})` : ''}${pages ? `, ${pages}` : ''}`;
    const shown = isWhole(citation) ? italic(title) : plain(title);
    return names ? sentence(`${names} (${yearOf(citation)})`, shown, place, linkOf(citation)) : sentence(shown, `(${yearOf(citation)})`, place, linkOf(citation));
  },
};
const mla: CitationStyle = {
  id: 'mla',
  title: 'MLA (9판)',
  order: 'name',
  inText(citation, { narrative, page }) {
    const name = who(citation, ' and ', 2);
    if (narrative) return page ? `${name} (${page})` : name;
    return `(${name}${page ? ` ${page}` : ''})`;
  },
  reference(citation) {
    const { authors, title, venue, volume, issue, pages, year } = citation;
    const [first, ...rest] = authors;
    const names = first && (authors.length > 2 ? `${familyFirst(first)}${korean(citation) ? ' 외' : ', et al.'}` : [familyFirst(first), ...rest.map((author) => givenFirst(author))].join(korean(citation) ? ', ' : ', and '));
    const place = [isWhole(citation) ? venue && plain(venue) : italic(venue), volume && `vol. ${volume}`, issue && `no. ${issue}`, year !== null && String(year), pages && `pp. ${pages}`].filter(Boolean).join(', ');
    return sentence(names ?? null, isWhole(citation) ? italic(title) : `“${plain(title)}.”`, place, linkOf(citation));
  },
};
const chicago: CitationStyle = {
  id: 'chicago',
  title: 'Chicago (저자-연도)',
  order: 'name',
  inText: authorYear({ paren: ' and ', narrative: ' and ' }, 3, ' ', (page) => `, ${page}`),
  reference(citation) {
    const { authors, title, venue, volume, issue, pages } = citation;
    const [first, ...rest] = authors;
    const names = first ? list([familyFirst(first), ...rest.map((author) => givenFirst(author))], korean(citation) ? ', ' : ', and ').replace(/^([^,]+, [^,]+) and /, '$1, and ') : null;
    const place = isWhole(citation) ? venue && plain(venue) : venue && `${italic(venue)}${volume ? ` ${volume}` : ''}${issue ? ` (${issue})` : ''}${pages ? `: ${pages}` : ''}`;
    return sentence(names, yearOf(citation), isWhole(citation) ? italic(title) : `“${plain(title)}.”`, place, linkOf(citation));
  },
};
const ieee: CitationStyle = {
  id: 'ieee',
  title: 'IEEE',
  order: 'cited',
  inText: (citation, { narrative, page, number = 1 }) => `${narrative ? `${who(citation, ' and ', 2)} ` : ''}[${number}${page ? `, p. ${page}` : ''}]`,
  reference(citation, number) {
    const { authors, title, venue, volume, issue, pages, year } = citation;
    const names = authors.length > 6 ? `${givenFirst(authors[0]!, initials(authors[0]!.given))} et al.` : list(authors.map((author) => givenFirst(author, initials(author.given))), korean(citation) ? ', ' : ', and ');
    const rest = [isWhole(citation) ? venue && plain(venue) : italic(venue), volume && `vol. ${volume}`, issue && `no. ${issue}`, pages && `pp. ${pages}`, year !== null && String(year)].filter(Boolean).join(', ');
    return `\\[${number}\\] ${sentence(`${names ? `${names}, ` : ''}${isWhole(citation) ? `${italic(title)}${rest && ','}` : `“${plain(title)}${rest && ','}”`}${rest && ` ${rest}`}`, linkOf(citation))}`;
  },
};

/** 고를 수 있는 양식. 새 양식은 여기에 하나 더한다 */
export const citationStyles: readonly CitationStyle[] = [apa, mla, chicago, ieee];
export const styleOf = (id: string): CitationStyle => citationStyles.find((style) => style.id === id) ?? apa;
export const formatInText = (citation: Citation, styleId: string, options: InTextOptions = {}): string => styleOf(styleId).inText(citation, options);
export const formatReference = (citation: Citation, styleId: string, number = 1): string => styleOf(styleId).reference(citation, number);

/** 참고문헌에 놓을 줄들. 인용한 차례로 받아 양식의 차례로 세운다 */
export function listReferences(cited: readonly Citation[], styleId: string): string[] {
  const nameOf = (citation: Citation) => (citation.authors[0] ? shortName(citation.authors[0]) : citation.title);
  const placed = styleOf(styleId).order === 'cited' ? cited : [...cited].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ko') || (a.year ?? 0) - (b.year ?? 0));
  return placed.map((citation, index) => formatReference(citation, styleId, index + 1));
}
