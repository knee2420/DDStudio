import type { BlockConfig } from '@blocknote/core';
import { Node } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import { typeOf } from '../../../common/blocks';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

export interface HeadingItem {
  /** 제목 블록의 id */
  id: string;
  level: number;
  text: string;
  /** 문서 안 위치 */
  pos: number;
}

/** 문서의 제목. 화면에 보이는 순서다 */
export function getHeadings({ state: { doc } }: { state: EditorState }): HeadingItem[] {
  const headings: HeadingItem[] = [];
  doc.descendants((block, pos) => {
    if (block.type.name !== 'blockContainer' || typeOf(block) !== 'heading') return;
    const { attrs, textContent } = block.firstChild!;
    headings.push({ id: block.attrs.id, level: attrs.level, text: textContent, pos });
  });
  return headings;
}

/** 제목 목록을 본문 안에 보여 주는 블록 */
export const tocConfig = { type: 'toc', propSchema: {}, content: 'none' } as const satisfies BlockConfig;

/** `:::toc :::` */
export const StoredToc = Node.create({ name: 'toc', ...atomBlock('toc') });
