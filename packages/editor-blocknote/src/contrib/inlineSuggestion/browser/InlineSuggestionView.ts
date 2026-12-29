import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { suggestionKey } from '../common/InlineSuggestion';
import './inlineSuggestion.css';

/** 제안을 커서 바로 뒤에 회색으로 그린다. 문서에는 들어가지 않는다 */
export const InlineSuggestionView = Extension.create({
  name: 'inlineSuggestionView',
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        decorations(state) {
          const shown = suggestionKey.getState(state);
          if (!shown) return null;
          const draw = () => {
            const ghost = document.createElement('span');
            ghost.className = 'dd-inline-suggestion';
            ghost.setAttribute('aria-hidden', 'true');
            ghost.contentEditable = 'false';
            ghost.textContent = shown.text;
            return ghost;
          };
          return DecorationSet.create(state.doc, [Decoration.widget(shown.pos, draw, { side: 1, key: shown.text, ignoreSelection: true })]);
        },
      },
    }),
  ],
});
