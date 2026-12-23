/**
 * 불릿 글자를 보여 줄 조각으로 나눈다. (편집하지 않을 때만 쓴다. 저장되는 글자는 그대로다)
 *
 * 한 줄짜리 글자라 제목·목록·인용 같은 블록 문법은 보지 않는다. `1. 항목` 도 글자 그대로다.
 * 밑줄(_)은 파일 이름에 흔해서 서식으로 보지 않는다.
 */

export type InlineStyle = 'bold' | 'italic' | 'strike' | 'highlight';

export type InlineToken =
  | { kind: 'text' | 'code'; text: string; start: number; styles: InlineStyle[] }
  /** target: 문서 이름(`[[…]]`), `#태그`, 웹 주소 가운데 하나. 앱에 그대로 넘긴다. */
  | { kind: 'wikilink' | 'tag' | 'link'; text: string; target: string; start: number; styles: InlineStyle[] };

const RULES = new RegExp(
  [
    '`(?<code>[^`\\n]+)`',
    '!?\\[\\[(?<wiki>[^[\\]\\n|]+)(?:\\|(?<alias>[^[\\]\\n]+))?\\]\\]',
    '\\[(?<name>[^\\]\\n]+)\\]\\((?<href>[^)\\s]+)\\)',
    '(?<url>https?:\\/\\/[^\\s<>]*[^\\s<>.,;:!?\'")\\]])',
    '(?<=^|\\s)(?<tag>#[\\p{L}\\p{N}_/-]*[\\p{L}_/-][\\p{L}\\p{N}_/-]*)',
    '\\*\\*(?<bold>(?=\\S).+?(?<=\\S))\\*\\*',
    '~~(?<strike>(?=\\S).+?(?<=\\S))~~',
    '==(?<highlight>(?=\\S).+?(?<=\\S))==',
    '(?<!\\*)\\*(?<italic>(?=[^\\s*])[^*\\n]*?(?<=[^\\s*]))\\*(?!\\*)',
  ].join('|'),
  'gu'
);

const STYLES = ['bold', 'strike', 'highlight', 'italic'] as const;

export function parseInline(text: string, offset = 0, styles: InlineStyle[] = []): InlineToken[] {
  const tokens: InlineToken[] = [];
  const plain = (from: number, to: number) => {
    if (to > from) tokens.push({ kind: 'text', text: text.slice(from, to), start: offset + from, styles });
  };

  let last = 0;
  for (const match of text.matchAll(RULES)) {
    const g = match.groups!;
    const at = match.index;
    plain(last, at);
    last = at + match[0].length;
    /** 보이는 글자가 원래 글자의 어디서 시작하는지 (누른 자리에 캐럿을 놓는 데 쓴다) */
    const startOf = (part: string) => offset + at + match[0].indexOf(part);

    const style = STYLES.find((name) => g[name] !== undefined);
    if (style) tokens.push(...parseInline(g[style], startOf(g[style]), [...styles, style]));
    else if (g.code) tokens.push({ kind: 'code', text: g.code, start: startOf(g.code), styles });
    else if (g.wiki) tokens.push({ kind: 'wikilink', text: g.alias ?? g.wiki, target: g.wiki, start: startOf(g.alias ?? g.wiki), styles });
    else if (g.name) tokens.push({ kind: 'link', text: g.name, target: g.href, start: startOf(g.name), styles });
    else if (g.url) tokens.push({ kind: 'link', text: g.url, target: g.url, start: offset + at, styles });
    else tokens.push({ kind: 'tag', text: g.tag, target: g.tag, start: offset + at, styles });
  }
  plain(last, text.length);
  return tokens;
}

/** 캐럿 바로 앞에서 쓰고 있는 `[[문서 이름`. 쓰는 중이 아니면 null */
export function wikilinkQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const match = /\[\[([^[\]\n|]*)$/.exec(text.slice(0, caret));
  return match ? { start: match.index, query: match[1] } : null;
}
