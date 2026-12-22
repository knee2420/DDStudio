import { Node, type Editor } from '@tiptap/core';
import { TableOfContents as TiptapTableOfContents } from '@tiptap/extension-table-of-contents';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

export interface HeadingItem {
  id: string;
  level: number;
  text: string;
  /** 문서 안 위치 */
  pos: number;
}

/** 문서의 제목을 모은다 (Tiptap의 목차). 화면이 있을 때만 모은다 */
export const TableOfContents = TiptapTableOfContents;

export const getHeadings = (editor: Editor): HeadingItem[] =>
  (editor.storage.tableOfContents?.content ?? []).map(({ id, originalLevel, textContent, pos }) => ({ id, level: originalLevel, text: textContent, pos }));

/** 제목 목록을 본문 안에 보여 주는 블록. `:::toc :::` */
export const TableOfContentsBlock = Node.create({
  name: 'toc',
  group: 'block',
  atom: true,
  parseHTML: () => [{ tag: 'nav[data-toc]' }],
  renderHTML: () => ['nav', { 'data-toc': '', class: 'dd-toc' }],
  ...atomBlock('toc'),
});
