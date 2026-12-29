import type { Uri } from 'contracts';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation';
import type { IDocumentWriting } from '../common/documentWriting';

/** 본문에 넣을 Markdown을 끌고 있을 때. 서재, AI의 답, 목차가 이것으로 끈다 */
export const MARKDOWN_DRAG_TYPE = 'application/x-dd-markdown';

/** 끌어 온 것 한 가지를 본문에 넣는 법 */
export interface DocumentDrop {
  type: string;
  /** 칸의 가장자리에서는 받지 않는다. 화면을 나눠 열 수 있는 것 */
  leavesEdge?: boolean;
  /** 넣을 Markdown. 다른 일을 했으면 null */
  read(accessor: ServicesAccessor, data: string, to: { uri: Uri; alt: boolean }): string | null | Promise<string | null>;
}
const drops: DocumentDrop[] = [{ type: MARKDOWN_DRAG_TYPE, read: (_, data) => data }];
export const registerDocumentDrop = (drop: DocumentDrop): void => void drops.unshift(drop);
export const findDocumentDrop = ({ types }: DataTransfer): DocumentDrop | undefined => drops.find(({ type }) => types.includes(type));

/** 화면의 그 점에 커서를 두고 넣는다. 글이 없는 자리면 문서 끝에 */
export function insertAt(writing: IDocumentWriting, content: Element, { x, y }: { x: number; y: number }, markdown: string): void {
  const at = document.caretPositionFromPoint(x, y);
  if (at && content.contains(at.offsetNode)) writing.caretAt(at.offsetNode, at.offset);
  writing.insert(markdown);
}
