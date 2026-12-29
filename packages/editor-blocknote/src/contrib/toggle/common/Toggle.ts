import { Node, type JSONContent } from '@tiptap/core';
import { paragraph } from '../../../common/markdown/BlockConverter';
import { withParagraphs } from '../../../common/markdown/tiptapNotation';
import type { BlockShape, Reading, Writing } from '../../../common/markdown/blockShape';

const OPEN = /^<details>\n<summary>([^\n]*)<\/summary>\n\n/;
const EDGE = /^<(\/?)details>[ \t]*$/gm;

/**
 * 저장 표기. GitHub와 다른 편집기도 접어서 보여 주는 HTML이다. 이 모양으로 적힌 것만 읽고, 다르게 적힌 HTML은 원문 그대로 둔다
 * `<details>` 줄, `<summary>제목</summary>` 줄, 빈 줄, 안의 블록들, 빈 줄, `</details>` 줄
 */
export const StoredToggle = Node.create({
  name: 'toggle',
  markdownTokenizer: {
    name: 'toggle',
    level: 'block',
    start: (src) => src.search(/^<details>\n<summary>/m),
    tokenize: (src, _tokens, lexer) => {
      const head = OPEN.exec(src);
      if (!head) return undefined;
      const end = closing(src);
      if (end === null) return undefined;
      const inside = src.slice(head[0].length, end.from);
      // 닫는 줄 앞에 빈 줄이 없으면 다시 쓸 때 모양이 달라진다
      if (inside !== '' && !/[^\n]\n\n$/.test(inside)) return undefined;
      return { type: 'toggle', raw: src.slice(0, end.to), tokens: withParagraphs(lexer.blockTokens(inside)), title: lexer.inlineTokens(head[1]!) };
    },
  },
  parseMarkdown: (token, helpers) => ({ type: 'toggle', content: [paragraph(helpers.parseInline((token as unknown as { title: never[] }).title)), ...helpers.parseChildren(token.tokens ?? [])] }),
  renderMarkdown: (node, helpers) => {
    const [title, ...body] = node.content ?? [];
    const inside = body.length > 0 ? `${helpers.renderChildren(body, '\n\n')}\n\n` : '';
    return `<details>\n<summary>${helpers.renderChildren(title?.content ?? [])}</summary>\n\n${inside}</details>`;
  },
});

/** 짝이 맞는 닫는 줄. 코드 블록 안에 적힌 것은 세지 않는다 */
function closing(src: string): { from: number; to: number } | null {
  const text = src.replace(/^( {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\2[`~]*[ \t]*$/gm, (code) => ' '.repeat(code.length));
  let level = 0;
  for (const match of text.matchAll(EDGE)) {
    level += match[1] ? -1 : 1;
    if (level === 0) return { from: match.index, to: match.index + match[0].length };
  }
  return null;
}

export const readToggle = ({ content }: JSONContent, to: Reading): BlockShape[] => [{ type: 'toggleListItem', ...to.body(content) }];

/** 첫 문단은 비어 있어도 적는다. 안의 블록이 제목 자리에 오지 않게 한다 */
export const writeToggle = ({ content, children }: BlockShape, to: Writing): JSONContent => ({ type: 'toggle', content: [paragraph(oneLine(to.inline(content))), ...to.blocks(children)] });

/** 제목은 한 줄이다. 줄바꿈은 `<br>`로 적는다 */
const oneLine = (nodes: JSONContent[]): JSONContent[] =>
  nodes.flatMap((node) => (node.type === 'hardBreak' ? [{ type: 'text', text: '<br>', marks: [{ type: 'rawInline' }] }] : [node]));
