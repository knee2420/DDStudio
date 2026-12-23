import type { InlineSpan } from '../../contract/types';

/** 이 안의 글자가 바뀌면 표시를 끼워 넣을 수 없는 곳: 코드, 링크, 수식, 태그, 주소 */
const WHOLE = /`[^`]*`|!?\[\[[^\]]*\]\]|!?\[[^\]]*\]\([^)]*\)|\$[^$\n]+\$|<[^>\n]+>|https?:\/\/\S+|:[a-z_]+:|\\./g;
const MARKER = /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+|>\s*)+/;
const SYNTAX = /[*_`~[\](){}<>|$\\#\n]/;

/**
 * 문단 안의 변경을 편집기가 제안으로 그리는 글({--지운 글--}{++더한 글++})로 바꾼다.
 * 서식 기호에 걸쳐 바뀌어 모양이 깨질 수 있으면 null. 그때는 앞뒤를 따로 보여 준다.
 */
export function toSuggestion(spans: readonly InlineSpan[]): string | null {
  for (const side of ['removed', 'added'] as const) {
    const shown = spans.filter((span) => span.kind === 'same' || span.kind === side);
    const text = shown.map((span) => span.text).join('');
    const fixed = Array.from(text.matchAll(WHOLE), (match) => [match.index, match.index + match[0].length] as const);
    const marker = MARKER.exec(text)?.[0].length ?? 0;
    let at = 0;
    for (const span of shown) {
      const [start, end] = [at, at + span.text.length];
      at = end;
      if (span.kind === 'same') continue;
      if (SYNTAX.test(span.text) || start < marker || fixed.some(([from, to]) => start < to && end > from)) return null;
    }
  }
  if (!spans.some((span) => span.kind === 'same')) return null;
  return spans.map(({ kind, text }) => (kind === 'same' ? text : kind === 'removed' ? `{--${text}--}` : `{++${text}++}`)).join('');
}
