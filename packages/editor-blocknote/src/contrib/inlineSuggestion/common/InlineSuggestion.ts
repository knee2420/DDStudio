import { Extension } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { contentNode } from '../../../common/blocks';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { insertBlocksInText, readBlocks } from '../../../common/markdownEditing';
import { documentEditorOf } from '../../../common/tiptapExtension';

/** 커서 뒤에 회색으로 보이는, 아직 문서가 아닌 글 */
export interface InlineSuggestionState {
  /** 커서의 자리 */
  pos: number;
  /** 남은 글. Markdown이다 */
  text: string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inlineSuggestion: {
      /** 커서 자리에 보인다. 글을 고르고 있거나 글이 없는 곳이면 하지 않는다. 이미 있으면 바꾼다 */
      showInlineSuggestion: (text: string) => ReturnType;
      hideInlineSuggestion: () => ReturnType;
      /** 문서에 넣는다. word면 한 마디만 넣고 나머지는 남긴다. 되돌리기 한 번으로 빠진다 */
      acceptInlineSuggestion: (part?: 'all' | 'word') => ReturnType;
    };
  }
}

export const suggestionKey = new PluginKey<InlineSuggestionState | null>('inlineSuggestion');

/** 지금 보이는 제안. 없으면 null */
export const getInlineSuggestion = (editor: DocumentEditor): InlineSuggestionState | null => suggestionKey.getState(editor.state) ?? null;

/** 다음 한 마디. 앞의 빈칸까지 함께 센다 */
export const nextWord = (text: string): string => /^\s*\S+/.exec(text)?.[0] ?? text;

const canShow = ({ selection: { empty, $head } }: EditorState): boolean => empty && $head.parent.isTextblock && !$head.parent.type.spec.code;

/** 친 글이 제안의 앞부분과 같으면 그만큼 줄이고, 다르면 버린다 */
function follow(before: InlineSuggestionState, transaction: Transaction, state: EditorState): InlineSuggestionState | null {
  const { empty, head } = state.selection;
  if (!empty) return null;
  if (!transaction.docChanged) return head === before.pos ? before : null;
  if (head <= before.pos || transaction.doc.content.size - transaction.before.content.size !== head - before.pos) return null;
  const typed = state.doc.textBetween(before.pos, head, '\n');
  if (!before.text.startsWith(typed) || before.text === typed) return null;
  return { pos: head, text: before.text.slice(typed.length) };
}

/** 회색 제안. 언제 부탁하고 무엇을 쓸지는 모른다 */
export const InlineSuggestion = Extension.create({
  name: 'inlineSuggestion',
  // Tab은 들여쓰기보다, 오른쪽 화살표는 커서 옮기기보다 먼저다
  priority: 1000,
  addCommands: () => ({
    showInlineSuggestion: (text) => ({ state, tr, dispatch }) => {
      if (text === '' || !canShow(state)) return false;
      dispatch?.(tr.setMeta(suggestionKey, { pos: state.selection.head, text }).setMeta('addToHistory', false));
      return true;
    },
    hideInlineSuggestion: () => ({ state, tr, dispatch }) => {
      if (!suggestionKey.getState(state)) return false;
      dispatch?.(tr.setMeta(suggestionKey, null).setMeta('addToHistory', false));
      return true;
    },
    acceptInlineSuggestion: (part = 'all') => ({ state, tr, dispatch, editor }) => {
      const shown = suggestionKey.getState(state);
      if (!shown) return false;
      if (!dispatch) return true;
      closeHistory(tr);
      const word = nextWord(shown.text);
      if (part === 'word' && word !== shown.text) {
        tr.insertText(word, shown.pos).setMeta(suggestionKey, { pos: shown.pos + word.length, text: shown.text.slice(word.length) });
        return true;
      }
      insertMarkdown(tr, documentEditorOf(editor), shown);
      tr.setMeta(suggestionKey, null).scrollIntoView();
      return true;
    },
  }),
  addKeyboardShortcuts() {
    // `commands`는 부를 때의 문서를 담으므로 누를 때마다 새로 꺼낸다
    const accept = (part: 'all' | 'word') => () => this.editor.commands.acceptInlineSuggestion(part);
    return {
      Tab: accept('all'),
      ArrowRight: accept('all'),
      'Mod-ArrowRight': accept('word'),
      Escape: () => this.editor.commands.hideInlineSuggestion(),
    };
  },
  addProseMirrorPlugins: () => [
    new Plugin<InlineSuggestionState | null>({
      key: suggestionKey,
      state: {
        init: () => null,
        apply(transaction, before, _old, state) {
          const given = transaction.getMeta(suggestionKey) as InlineSuggestionState | null | undefined;
          return given !== undefined ? given : before && follow(before, transaction, state);
        },
      },
    }),
  ],
});

function insertMarkdown(tr: Transaction, editor: DocumentEditor, { pos, text }: InlineSuggestionState): void {
  const { blocks } = readBlocks(editor, text);
  const first = contentNode(blocks[0]);
  if (blocks.length === 1 && first.type.name === 'paragraph') tr.insert(pos, first.content);
  else insertBlocksInText(tr, pos, pos, blocks);
}
