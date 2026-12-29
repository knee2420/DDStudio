import type { Uri } from 'contracts';
import type { IDocumentIndex } from './documentIndex';

/** 본문에 넣을 링크. 끌기를 시작할 때 바로 담아야 하므로 기다리지 않는다 */
export function linkToDocument(index: IDocumentIndex, uri: Uri, heading: string | null = null): string {
  return `[[${index.linkToNow(uri)}${heading ? `#${heading}` : ''}]]`;
}
/** Markdown의 제목 줄이면 그 제목 */
export const headingOf = (line: string): string | null => /^#{1,6}\s+(.+?)\s*#*$/.exec(line.trim())?.[1] ?? null;
