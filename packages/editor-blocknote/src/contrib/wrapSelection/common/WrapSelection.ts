import { createExtension } from '@blocknote/core';
import { Plugin, TextSelection } from '@tiptap/pm/state';

const PAIRS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '「': '」', '『': '』', '“': '”', '‘': '’' };
/** Markdown에서 글을 감싸는 글자는 그 모양으로 바꾼다 */
const STYLES: Readonly<Record<string, string>> = { '*': 'italic', _: 'italic', '`': 'code', '~': 'strike', '=': 'textHighlight' };

/** 글을 고른 채 괄호나 `*`를 치면 지우지 않고 감싼다 */
export const wrapSelection = createExtension(() => ({
  key: 'wrapSelection',
  prosemirrorPlugins: [
    new Plugin({
      props: {
        handleTextInput(view, from, to, text) {
          const { state } = view;
          if (from === to || !(state.selection instanceof TextSelection) || !state.selection.$from.sameParent(state.selection.$to) || state.selection.$from.parent.type.spec.code) return false;
          const { tr } = state;
          const style = STYLES[text] && state.schema.marks[STYLES[text]];
          if (style) view.dispatch(tr.doc.rangeHasMark(from, to, style) ? tr.removeMark(from, to, style) : tr.addMark(from, to, style.create()));
          else if (PAIRS[text]) {
            tr.insertText(PAIRS[text], to).insertText(text, from);
            view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + 1, to + 1)));
          } else return false;
          return true;
        },
      },
    }),
  ],
}));
