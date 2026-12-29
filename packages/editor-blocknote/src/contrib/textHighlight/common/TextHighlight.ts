import { createStyleSpec } from '@blocknote/core';
import { Mark } from '@tiptap/core';
import type { DocumentEditor } from '../../../common/DocumentEditor';

/** 형광펜. 색은 하나다 */
export const textHighlightStyle = createStyleSpec(
  { type: 'textHighlight', propSchema: 'boolean' },
  { render: () => ((dom) => ({ dom, contentDOM: dom }))(document.createElement('mark')) },
);

/** `==글자==` */
export const StoredTextHighlight = Mark.create({
  name: 'textHighlight',
  markdownTokenizer: {
    name: 'textHighlight',
    level: 'inline',
    start: (src) => src.search(/==(?=[^\s=])/),
    tokenize: (src, _tokens, lexer) => {
      const match = /^==(?=[^\s=])((?:[^=\n]|=(?!=))*[^\s=])==(?!=)/.exec(src);
      return match ? { type: 'textHighlight', raw: match[0], text: match[1], tokens: lexer.inlineTokens(match[1]) } : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.applyMark('textHighlight', helpers.parseInline(token.tokens ?? [])),
  renderMarkdown: (node, helpers) => `==${helpers.renderChildren(node)}==`,
});

/** 고른 글을 칠하거나 지운다. 고른 것이 없으면 커서가 있는 블록의 글 전체다 */
export function toggleTextHighlight(editor: DocumentEditor): void {
  const { from, to, empty, $from } = editor.state.selection;
  const range = empty ? { from: $from.start(), to: $from.end() } : { from, to };
  const type = editor.pmSchema.marks.textHighlight;
  if (!$from.parent.inlineContent || range.from === range.to) return;
  const { tr } = editor.state;
  editor.view.dispatch(tr.doc.rangeHasMark(range.from, range.to, type) ? tr.removeMark(range.from, range.to, type) : tr.addMark(range.from, range.to, type.create()));
}
