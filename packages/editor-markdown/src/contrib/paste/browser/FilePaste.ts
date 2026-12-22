import type { Editor, EditorEvents } from '@tiptap/core';
import { FileHandler } from '@tiptap/extension-file-handler';
import { fileKind } from '../../../common/fileKind';
import { servicesOf, type EditorServices } from '../../../common/services';

/** 붙여 넣거나 끌어 놓은 파일을 앱에 저장하고 이미지나 미디어로 넣는다. 그 밖의 파일은 링크가 된다 */
export const filePaste = ({ saveFile }: EditorServices) =>
  FileHandler.configure(
    // 저장할 곳이 없으면 파일을 받지 않는다
    saveFile && {
      consumePasteEvent: true,
      onPaste: (editor, files) => void insertFiles(editor, files, editor.state.selection.from),
      onDrop: (editor, files, pos) => void insertFiles(editor, files, pos),
    },
  );

async function insertFiles(editor: Editor, files: File[], pos: number): Promise<void> {
  const { utils } = editor;
  let at = utils.createMappablePosition(pos);
  // 저장을 기다리는 동안 글이 바뀌면 넣을 자리도 따라간다
  const follow = ({ transaction }: EditorEvents['transaction']) => {
    at = utils.getUpdatedPosition(at, transaction).position;
  };
  editor.on('transaction', follow);
  for (const file of files) {
    const path = await servicesOf(editor).saveFile!(file).catch(() => null);
    if (path === null || editor.isDestroyed) continue;
    editor.commands.insertContentAt(at.position, content(file, path));
    // 다음 파일은 방금 넣은 것 뒤에 넣는다
    at = utils.createMappablePosition(at.position);
  }
  editor.off('transaction', follow);
}

function content(file: File, src: string) {
  const kind = fileKind(file.name);
  if (kind === 'image') return { type: 'paragraph', content: [{ type: 'image', attrs: { src } }] };
  if (kind) return { type: kind, attrs: { src } };
  return { type: 'text', text: file.name, marks: [{ type: 'link', attrs: { href: src } }] };
}
