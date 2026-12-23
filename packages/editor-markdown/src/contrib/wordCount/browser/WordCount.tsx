import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { countCharacters } from '../common/CharacterCount';
import './wordCount.css';

/** 단어 수와 글자 수. 글자를 골랐으면 고른 부분만 센다. 앱이 원하는 자리에 놓는다 */
export function WordCount({ editor }: { editor: Editor }) {
  const services = servicesOf(editor);
  const { words, characters, withoutSpaces } = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { doc, selection } = editor.state;
      const node = selection.empty ? doc : doc.cut(selection.from, selection.to);
      const { characterCount } = editor.storage;
      return {
        words: characterCount.words({ node }),
        characters: characterCount.characters({ node }),
        // 수식, 멘션처럼 글자가 아닌 것은 빼고 센다
        withoutSpaces: countCharacters(node.textBetween(0, node.content.size, undefined, () => '').replace(/\s/g, '')),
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
