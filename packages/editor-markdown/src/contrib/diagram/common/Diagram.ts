import { InputRule, Node } from '@tiptap/core';
import { replaceWithAtom } from '../../../common/insertAtom';

/** 도표 (Mermaid). GitHub, Obsidian처럼 언어가 mermaid인 코드 블록으로 저장한다 */
export const Diagram = Node.create({
  name: 'diagram',
  // 코드 블록의 입력 규칙보다 먼저 본다
  priority: 110,
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    code: { default: '', parseHTML: (element) => element.dataset.diagram ?? '', renderHTML: ({ code }) => ({ 'data-diagram': code }) },
  }),
  parseHTML: () => [{ tag: 'div[data-diagram]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes],
  renderText: ({ node }) => fenced(node.attrs.code),
  markdownTokenizer: {
    name: 'diagram',
    level: 'block',
    start: (src) => src.search(/(?<=\n)(?:```|~~~)`*~*mermaid[ \t]*\n/),
    // 이름 뒤에 다른 글자가 더 있거나 닫지 않은 것은 코드 블록으로 남는다
    tokenize: (src) => {
      const match = /^(`{3,}|~{3,})mermaid[ \t]*\n(?:([\s\S]*?)\n)?\1[`~]*[ \t]*(?:\n+|$)/.exec(src);
      return match ? { type: 'diagram', raw: match[0], code: match[2] ?? '' } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'diagram', attrs: { code: token.code } }),
  renderMarkdown: (node) => fenced(node.attrs?.code ?? ''),
  addInputRules() {
    return [
      new InputRule({
        find: /^```mermaid\s$/,
        handler: ({ state, range }) => replaceWithAtom(state.tr, this.type.create(), range),
      }),
    ];
  },
});

/** 안에 ```가 있으면 더 긴 울타리로 감싼다 */
function fenced(code: string): string {
  const fence = '`'.repeat(Math.max(2, ...(code.match(/^`{3,}/gm) ?? []).map(({ length }) => length)) + 1);
  return `${fence}mermaid\n${code ? `${code}\n` : ''}${fence}`;
}
