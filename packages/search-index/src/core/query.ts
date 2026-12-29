/** 찾기 칸에 적은 말을 나눈 것 */
export interface ParsedQuery {
  /** 모두 들어 있어야 하는 말 */
  words: string[];
  filters: { by: 'word' | 'tag' | 'path' | 'file'; text: string; not: boolean }[];
}

const TERM = /(-?)(?:(tag|path|file|content):)?(?:"([^"]*)"|(\S+))/giu;

/** `봄 계획 -초안 "정확한 말" tag:일 path:회의 file:보고서` */
export function parseQuery(text: string): ParsedQuery {
  const words: string[] = [];
  const filters: ParsedQuery['filters'] = [];
  for (const [whole, minus, key, quoted, bare] of text.matchAll(TERM)) {
    const by = (key?.toLowerCase() ?? 'content') as 'content' | 'tag' | 'path' | 'file';
    const value = quoted ?? bare ?? '';
    // 줄표만 적었거나 콜론 뒤가 비었으면 그 글자를 찾는다
    if (!value) {
      if (whole.trim()) words.push(whole.trim());
    } else if (by === 'content' && !minus) words.push(value);
    else filters.push({ by: by === 'content' ? 'word' : by, text: by === 'tag' ? value.replace(/^#/, '') : value, not: minus === '-' });
  }
  return { words, filters };
}
