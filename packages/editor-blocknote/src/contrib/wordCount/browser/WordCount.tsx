import { useEditorState } from '@blocknote/react';
import { message } from '../../../browser/messages';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { countCharacters } from '../common/CharacterCount';
import './wordCount.css';

/** 단어 수와 글자 수. 글자를 골랐으면 고른 부분만 센다. 앱이 원하는 자리에 놓는다 */
export function WordCount({ editor }: { editor: DocumentEditor }) {
  const { services } = editor;
  const { words, characters, withoutSpaces } = useEditorState({
    editor,
    selector: () => {
      const { doc, selection } = editor.state;
      const node = selection.empty ? doc : doc.cut(selection.from, selection.to);
      const { characterCount } = editor._tiptapEditor.storage;
      return {
        words: characterCount.words({ node }),
        characters: characterCount.characters({ node }),
        withoutSpaces: countCharacters(node.textContent.replace(/\s/g, '')),
      };
    },
  });
  return (
    <div className="dd-word-count">
      <span>{`${words} ${message(services, 'count.words')}`}</span>
      <span>{`${characters} ${message(services, 'count.characters')} (${message(services, 'count.withoutSpaces')} ${withoutSpaces})`}</span>
    </div>
  );
}
