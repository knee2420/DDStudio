import type { DocumentEditor } from '../../../common/DocumentEditor';

/** 원본을 가리키는 동기화 블록을 클립보드에 복사한다. 다른 문서에 붙여 넣으면 된다 */
export function copyReference(editor: DocumentEditor, { target, block }: { target: string; block: string }): Promise<void> {
  const reference = { type: 'blockContainer', content: [{ type: 'syncedBlock', attrs: { target, block } }] };
  return navigator.clipboard.writeText(editor.markdown.serialize({ type: 'doc', content: [{ type: 'blockGroup', content: [reference] }] }));
}
