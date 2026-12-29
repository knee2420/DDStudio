import type { Citation } from 'contracts';
import type { NewCitation } from '../contract/types';

export const readDoi = (text: string): string | null => /\b10\.\d{4,9}\/[^\s"<>]+/i.exec(text)?.[0].replace(/[.,;)]+$/, '').toLowerCase() ?? null;

export interface CitationsOptions {
  createId(): string;
  now(): number;
}
export function createCitations({ createId, now }: CitationsOptions) {
  return {
    create(given: NewCitation): Citation {
      const at = now();
      const text = (value: string | null | undefined) => value?.trim() || null;
      const title = given.title.replace(/\s+/g, ' ').trim();
      if (title === '') throw new Error('제목이 없는 서지는 만들 수 없습니다');
      return {
        citationId: createId(), kind: given.kind ?? 'document', title, authors: given.authors ?? [], year: given.year ?? null,
        venue: text(given.venue), volume: text(given.volume), issue: text(given.issue), pages: text(given.pages)?.replace(/-+/g, '–') ?? null,
        doi: given.doi ? readDoi(given.doi) : null, url: text(given.url), abstract: given.abstract?.trim() ?? '', citedBy: given.citedBy ?? null, openAccess: given.openAccess ?? null,
        sourceId: given.sourceId ?? null, uri: given.uri ?? null, origin: given.origin ?? 'manual', createdAt: at, updatedAt: at,
      };
    },
    /** 번호와 만든 때는 그대로 두고 고친다 */
    update: (citation: Citation, change: Partial<NewCitation>): Citation => ({ ...citation, ...change, title: change.title?.trim() || citation.title, updatedAt: now() }),
  };
}

const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** DOI가 같거나, DOI가 어긋나지 않으면서 제목과 해가 같으면 같은 자료다 */
export function isSameWork(a: Citation, b: Citation): boolean {
  if (a.doi && b.doi) return a.doi === b.doi;
  return plain(a.title) === plain(b.title) && (a.year === null || b.year === null || a.year === b.year);
}
/** 앞의 것을 남기고 비어 있는 값만 뒤의 것으로 채운다 */
export function mergeCitations(kept: Citation, other: Citation): Citation {
  const merged = Object.fromEntries(Object.entries(kept).map(([key, value]) => {
    const isEmpty = value === null || value === '' || (Array.isArray(value) && value.length === 0);
    return [key, isEmpty ? other[key as keyof Citation] : value];
  }));
  return merged as Citation;
}
/** 앞에 나온 차례를 지킨다 */
export function uniqueCitations(citations: readonly Citation[]): Citation[] {
  const kept: Citation[] = [];
  for (const citation of citations) {
    const at = kept.findIndex((each) => isSameWork(each, citation));
    if (at < 0) kept.push(citation);
    else kept[at] = mergeCitations(kept[at]!, citation);
  }
  return kept;
}
