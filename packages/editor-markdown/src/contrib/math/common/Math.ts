import { InputRule } from '@tiptap/core';
import { BlockMath as TiptapBlockMath, InlineMath as TiptapInlineMath } from '@tiptap/extension-mathematics';
import { replaceWithAtom } from '../../../common/insertAtom';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    setInlineMath: {
      /** 고른 글자를 문장 속 수식으로 바꾼다. 고른 글자가 없으면 빈 수식을 넣는다 */
      setInlineMath: () => ReturnType;
    };
  }
}

/** 문장 속 수식. `$x^2$` */
export const InlineMath = TiptapInlineMath.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      setInlineMath: () => ({ tr, dispatch }) => {
        const { $from, $to, from, to } = tr.selection;
        if (!$from.sameParent($to) || !$from.parent.inlineContent || !$from.parent.canReplaceWith($from.index(), $to.indexAfter(), this.type)) return false;
        if (dispatch) replaceWithAtom(tr, this.type.create({ latex: oneLine(tr.doc.textBetween(from, to, ' ')) }));
        return true;
      },
    };
  },
  addKeyboardShortcuts: () => ({ 'Mod-Shift-e': ({ editor }) => editor.commands.setInlineMath() }),
  // 제목, 찾기, 글자 수에서도 적힌 글자로 센다
  extendNodeSchema: (extension) => (extension.name === 'inlineMath' ? { leafText: renderInline } : {}),
  renderText: ({ node }) => renderInline(node),
  markdownTokenizer: {
    name: 'inlineMath',
    level: 'inline',
    start: (src) => src.indexOf('$'),
    // `$20,000에서 $30,000`처럼 돈을 적은 글은 수식이 아니다 (Pandoc의 기준)
    tokenize: (src) => {
      const match = /^\$(?!\s)((?:\\[^\n]|[^\\$\n])+)(?<!\s)\$(?!\d)/.exec(src);
      return match ? { type: 'inlineMath', raw: match[0], latex: match[1] } : undefined;
    },
  },
  renderMarkdown: (node) => renderInline(node),
});

/** 한 줄로 만들고 앞뒤의 `$`를 뗀다 */
const oneLine = (latex: string) => latex.replace(/\s*\n\s*/g, ' ').trim().replace(/^\$+(.*?)\$+$/, '$1').trim();

function renderInline(node: { attrs?: Record<string, unknown> }): string {
  // 안의 `$`에서 수식이 끝나지 않게 한다. 혼자 남은 끝의 역슬래시는 닫는 `$`를 지운다
  const latex = oneLine(String(node.attrs?.latex ?? '')).replace(/\\.|\$|\\$/g, (found) => (found === '$' ? '\\$' : found === '\\' ? '' : found));
  return latex && `$${latex}$`;
}

/** 수식 블록. `$$`와 `$$` 사이에 적는다 */
export const BlockMath = TiptapBlockMath.extend({
  draggable: true,
  addAttributes() {
    // 원본에서 `$$`와 수식 사이가 줄바꿈인지 빈칸인지. 저장할 때 같은 모양으로 쓴다
    return { ...this.parent?.(), before: { default: '\n', rendered: false }, after: { default: '\n', rendered: false } };
  },
  renderText: ({ node }) => renderBlock(node),
  markdownTokenizer: {
    name: 'blockMath',
    level: 'block',
    start: (src) => src.search(/(?<=\n)\$\$/),
    tokenize: (src) => {
      const match = /^\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/.exec(src);
      return match ? { type: 'blockMath', raw: match[0], latex: match[1] } : undefined;
    },
  },
  parseMarkdown: (token) => {
    const [, before, latex, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(token.latex)!;
    return { type: 'blockMath', attrs: latex ? { latex, before, after } : { latex } };
  },
  renderMarkdown: (node) => renderBlock(node),
  addInputRules() {
    return [
      ...(this.parent?.() ?? []),
      new InputRule({
        find: /^\$\$\s$/,
        handler: ({ state, range }) => replaceWithAtom(state.tr, this.type.create(), range),
      }),
    ];
  },
});

function renderBlock(node: { attrs?: Record<string, unknown> }): string {
  const { latex, before = '\n', after = '\n' } = node.attrs ?? {};
  // 줄 끝의 `$$`에서 블록이 끝나지 않게 한다
  const body = String(latex ?? '').trim().replace(/\$\$(?=[ \t]*(?:\n|$))/g, '$ $');
  return `$$${before}${body}${after}$$`;
}

