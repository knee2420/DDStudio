import type { Citation, CitationExtra, NewCitation } from '../contract/types';

export const readDoi = (text: string): string | null => /\b10\.\d{4,9}\/[^\s"<>]+/i.exec(text)?.[0].replace(/[.,;)]+$/, '').toLowerCase() ?? null;

export interface CitationsOptions<C extends Citation> {
  createId(): string;
  now(): number;
  /** 앱이 더한 칸의 처음 값 */
  extra(): CitationExtra<C>;
}
export function createCitations<C extends Citation = Citation>({ createId, now, extra }: CitationsOptions<C>) {
  return {
    create(given: NewCitation<C>): C {
      const at = now();
      const text = (value: string | null | undefined) => value?.trim() || null;
      const title = given.title.replace(/\s+/g, ' ').trim();
      if (title === '') throw new Error('제목이 없는 서지는 만들 수 없습니다');
      const {
        kind, title: _title, authors, year, venue, volume, issue, pages, doi, url, abstract, citedBy, openAccess, origin, ...more
      } = given as NewCitation;
      const own: Citation = {
        citationId: createId(), kind: kind ?? 'document', title, authors: authors ?? [], year: year ?? null,
        venue: text(venue), volume: text(volume), issue: text(issue), pages: text(pages)?.replace(/-+/g, '–') ?? null,
        doi: doi ? readDoi(doi) : null, url: text(url), abstract: abstract?.trim() ?? '', citedBy: citedBy ?? null, openAccess: openAccess ?? null,
        origin: origin ?? 'manual', createdAt: at, updatedAt: at,
      };
      return { ...extra(), ...more, ...own } as C;
    },
    /** 번호와 만든 때는 그대로 두고 고친다 */
    update: (citation: C, change: Partial<NewCitation<C>>): C => ({ ...citation, ...change, title: change.title?.trim() || citation.title, updatedAt: now() }),
  };
}

const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** DOI가 같거나, DOI가 어긋나지 않으면서 제목과 해가 같으면 같은 자료다 */
export function isSameWork(a: Citation, b: Citation): boolean {
  if (a.doi && b.doi) return a.doi === b.doi;
  return plain(a.title) === plain(b.title) && (a.year === null || b.year === null || a.year === b.year);
}
/** 앞의 것을 남기고 비어 있는 값만 뒤의 것으로 채운다 */
export function mergeCitations<C extends Citation>(kept: C, other: C): C {
  const merged = Object.fromEntries(Object.entries(kept).map(([key, value]) => {
    const isEmpty = value === null || value === '' || (Array.isArray(value) && value.length === 0);
    return [key, isEmpty ? other[key as keyof C] : value];
  }));
  return merged as C;
}
/** 앞에 나온 차례를 지킨다 */
export function uniqueCitations<C extends Citation>(citations: readonly C[]): C[] {
  const kept: C[] = [];
  for (const citation of citations) {
    const at = kept.findIndex((each) => isSameWork(each, citation));
    if (at < 0) kept.push(citation);
    else kept[at] = mergeCitations(kept[at]!, citation);
  }
  return kept;
}
