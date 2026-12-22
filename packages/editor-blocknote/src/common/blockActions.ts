import { insertOrUpdateBlockForSlashMenu, type PartialBlock } from '@blocknote/core';
import { FilePanelExtension } from '@blocknote/core/extensions';
import type { DocumentEditor } from './DocumentEditor';

/** 커서가 있는 빈 줄을 블록으로 바꾼다. 글이 있으면 그 아래에 넣는다 */
export const insertBlock = (editor: DocumentEditor, block: PartialBlock<any, any, any>) => insertOrUpdateBlockForSlashMenu(editor, block);

/** 파일이나 주소가 필요한 블록을 넣고, 넣을 창을 바로 연다. BlockNote의 이미지 항목과 같다 */
export function insertFileBlock(editor: DocumentEditor, type: string): void {
  const { id } = insertBlock(editor, { type });
  editor.getExtension(FilePanelExtension)?.showMenu(id);
}
