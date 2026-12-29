import { getNodeById, insertOrUpdateBlockForSlashMenu, type PartialBlock } from '@blocknote/core';
import { FilePanelExtension } from '@blocknote/core/extensions';
import { TextSelection } from '@tiptap/pm/state';
import type { DocumentEditor } from './DocumentEditor';

/** 커서가 있는 빈 줄을 블록으로 바꾼다. 글이 있으면 그 아래에 넣는다 */
export const insertBlock = (editor: DocumentEditor, block: PartialBlock<any, any, any>) => insertOrUpdateBlockForSlashMenu(editor, block);

/** 파일이나 주소가 필요한 블록을 넣고, 넣을 창을 바로 연다. BlockNote의 이미지 항목과 같다 */
export function insertFileBlock(editor: DocumentEditor, type: string): void {
  const { id } = insertBlock(editor, { type });
  editor.getExtension(FilePanelExtension)?.showMenu(id);
}

type AnyBlock = NonNullable<ReturnType<DocumentEditor['getBlock']>>;
const withoutIds = ({ id: _id, children, ...block }: AnyBlock): Record<string, unknown> => ({ ...block, children: (children as AnyBlock[]).map(withoutIds) });

/** 바로 아래에 하나 더. 딸린 것도 함께. 여럿이면 순서대로 묶어 마지막 것의 아래에 넣는다 */
export function duplicateBlocks(editor: DocumentEditor, blockIds: readonly string[]): void {
  const blocks = blockIds.map((id) => editor.getBlock(id)).filter((block) => block !== undefined);
  if (blocks.length > 0) editor.insertBlocks(blocks.map((block) => withoutIds(structuredClone(block))) as Parameters<typeof editor.insertBlocks>[0], blocks.at(-1)!, 'after');
}

/** 블록들을 저장하는 표기로 */
export function blocksToMarkdown(editor: DocumentEditor, blockIds: readonly string[]): string {
  const nodes = blockIds.map((id) => getNodeById(id, editor.state.doc)?.node).filter((node) => node !== undefined);
  return editor.markdown.serialize({ type: 'doc', content: [{ type: 'blockGroup', content: nodes.map((node) => node.toJSON()) }] });
}

/** 블록의 글을 모두 고른다. 딸린 블록은 빼고 */
export function selectBlockText(editor: DocumentEditor, blockId: string): void {
  editor.state.doc.descendants((node, at) => {
    if (node.type.name !== 'blockContainer' || node.attrs.id !== blockId) return;
    const content = node.firstChild!;
    if (content.isTextblock) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, at + 2, at + 2 + content.content.size)));
    editor.focus();
  });
}
