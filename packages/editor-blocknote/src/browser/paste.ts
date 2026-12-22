import type { BlockNoteEditorOptions } from '@blocknote/core';
import { Slice } from '@tiptap/pm/model';
import { contentNode } from '../common/blocks';
import type { DocumentEditor } from '../common/DocumentEditor';
import { readBlocks } from '../common/markdownEditing';

type PasteHandler = NonNullable<BlockNoteEditorOptions<any, any, any>['pasteHandler']>;

/**
 * 붙여 넣기. 웹 페이지, 코드, 파일은 BlockNote가 한다.
 * 글자만 있을 때만 우리 저장 표기(`:::callout`, `[wikilink …]` 등)까지 아는 변환기로 읽는다
 */
export const pasteHandler: PasteHandler = ({ event, editor: blockNote, defaultPasteHandler }) => {
  const editor = blockNote as unknown as DocumentEditor;
  const data = event.clipboardData;
  if (!data || editor.state.selection.$from.parent.type.spec.code) return defaultPasteHandler();

  const text = data.getData('text/plain');
  const plain = data.types.length > 0 && data.types.every((type) => type === 'text/plain');
  // 주소 하나면 BlockNote가 링크로 만든다. 글자를 골랐으면 그 글자에 건다
  return plain && !isAddress(text) ? pasteMarkdown(editor, text) : defaultPasteHandler();
};

const isAddress = (text: string) => /^\s*https?:\/\/\S+\s*$/.test(text);

function pasteMarkdown(editor: DocumentEditor, markdown: string): boolean {
  const { from, to } = editor.state.selection;
  const { blocks } = readBlocks(editor, markdown);
  const isText = (index: number) => contentNode(blocks.at(index)!).type.name === 'paragraph';
  if (!isText(0)) return editor.commands.replaceMarkdown({ at: { from, to }, markdown });
  // 글로 시작하면 커서가 있는 줄에 이어 붙인다. 숫자는 blockContainer > 글의 두 겹을 연다는 뜻이다
  const group = editor.pmSchema.nodes.blockGroup.create(null, blocks);
  editor.view.dispatch(editor.state.tr.replaceSelection(new Slice(group.content, 2, isText(-1) ? 2 : 0)).scrollIntoView());
  return true;
}
