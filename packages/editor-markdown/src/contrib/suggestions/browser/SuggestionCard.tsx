import { Pressable } from 'design-kit/core/inputs/pressable';
import { posToDOMRect } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { floatingPanel, type FloatingPanelProps } from '../../../browser/floatingPanel';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { getSuggestions, type Suggestion } from '../common/SuggestedEdits';
import './suggestionCard.css';

/** 커서가 있는 제안 */
const suggestionAt = ({ state }: FloatingPanelProps['editor']): Suggestion | undefined =>
  getSuggestions(state.doc).find(({ from, to }) => from <= state.selection.from && state.selection.to <= to);

function SuggestionCardPanel({ editor }: FloatingPanelProps) {
  const services = servicesOf(editor);
  const suggestion = useEditorState({ editor, selector: ({ editor }) => suggestionAt(editor) });
  if (!suggestion) return null;
  const { id, author, inserted, deleted } = suggestion;
  return (
    <div className="dd-controls dd-doc-toolbar dd-suggestion-card">
      {author && <small>{author}</small>}
      {deleted && <del>{deleted}</del>}
      {inserted && <ins>{inserted}</ins>}
      <Pressable onClick={() => editor.chain().focus().acceptSuggestion(id).run()}>
        {message(services, 'suggestion.accept')}
      </Pressable>
      <Pressable onClick={() => editor.chain().focus().rejectSuggestion(id).run()}>
        {message(services, 'suggestion.reject')}
      </Pressable>
    </div>
  );
}

/** 제안에 커서를 두면 뜨는 수락, 거절 */
export const SuggestionCard = floatingPanel({
  name: 'suggestionCard',
  component: SuggestionCardPanel,
  placement: 'bottom-start',
  anchor: (editor) => {
    const suggestion = suggestionAt(editor);
    return suggestion ? posToDOMRect(editor.view, suggestion.from, suggestion.to) : null;
  },
});
