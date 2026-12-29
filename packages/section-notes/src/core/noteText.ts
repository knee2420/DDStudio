import type { SectionNote } from '../contract/note';

const REF = /@\[([^\]]+)\]\(ref:([^)]+)\)/g;
export interface TextPart {
  text: string;
  /** 자료면 그 번호 */
  ref: string | null;
}
/** 글과 끼운 자료로 나눈다 */
export function partsOf(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const match of text.matchAll(REF)) {
    if (match.index > from) parts.push({ text: text.slice(from, match.index), ref: null });
    parts.push({ text: match[1]!, ref: match[2]! });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), ref: null });
  return parts;
}
export const refToken = (id: string, title: string): string => `@[${title.replace(/[\[\]()\n]/g, ' ').trim() || '자료'}](ref:${id})`;
export const refIdsOf = (text: string): string[] => [...new Set(partsOf(text).flatMap(({ ref }) => ref ?? []))];
export const withoutRef = (text: string, id: string): string => text.replace(REF, (token, _title, own) => (own === id ? '' : token));

/** 자료는 이름만 남긴 글 */
export const plainNote = (text: string): string => partsOf(text).map((part) => part.text).join('');
/** 불릿 표시를 뗀, 빈 줄이 아닌 줄들 */
export const noteLines = (text: string): string[] => plainNote(text).split('\n').map((line) => line.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);

const short = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 2)}…` : text);
/** 적은 것이 있으면 그 첫 줄, 불릿이면 그 글, 아니면 줄 번호 */
export function titleOf({ text, bullet, line }: { text: string; bullet: string | null; line: number | null }): string {
  const [first] = noteLines(text);
  if (first) return short(first, 36);
  if (bullet !== null) return short(bullet.trim(), 26) || '불릿 메모';
  return line === null ? '문서 메모' : `L${line} 빈칸 메모`;
}
export const isEmptyNote = ({ text, added, excluded }: Pick<SectionNote, 'text' | 'added' | 'excluded'>): boolean => noteLines(text).length === 0 && added.length === 0 && excluded.length === 0;
