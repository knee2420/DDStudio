import { PositionPopover, useEditorState } from '@blocknote/react';
import { message } from '../../../browser/messages';
import type { EditorUiProps } from '../../../browser/viewContribution';
import { getSuggestions } from '../common/SuggestedEdits';
import './suggestionCard.css';

/** 제안에 커서를 두면 뜨는 수락, 거절 */
export function SuggestionCard({ editor }: EditorUiProps) {
  const { services } = editor;
  const suggestion = useEditorState({
    editor,
    selector: () => {
      const { doc, selection } = editor.state;
      return getSuggestions(doc).find(({ from, to }) => from <= selection.from && selection.to <= to);
    },
  });
  if (!suggestion || !editor.isEditable) return null;
  const { id, author, inserted, deleted, from, to } = suggestion;
  return (
    <PositionPopover position={{ from, to }} useFloatingOptions={{ open: true, placement: 'bottom-start' }} focusManagerProps={{ disabled: true }} elementProps={{ style: { zIndex: 50 } }}>
      <div className="dd-controls dd-doc-toolbar dd-suggestion-card">
        {author && <small>{author}</small>}
        {deleted && <del>{deleted}</del>}
        {inserted && <ins>{inserted}</ins>}
        <button type="button" onClick={() => editor.chain().focus().acceptSuggestion(id).run()}>
          {message(services, 'suggestion.accept')}
        </button>
        <button type="button" onClick={() => editor.chain().focus().rejectSuggestion(id).run()}>
          {message(services, 'suggestion.reject')}
        </button>
      </div>
    </PositionPopover>
  );
}
