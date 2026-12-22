import { insertBlock } from '../../../common/blockActions';
import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { StoredToc, tocConfig } from './TableOfContents';

/** 목차 */
export const tableOfContents: Contribution = {
  name: 'tableOfContents',
  blocks: { toc: blockWithoutView(tocConfig) },
  storage: [StoredToc],
  menuItems: [{ id: 'toc', group: 'layout', label: 'block.toc', icon: '☰', keywords: ['toc', 'contents'], run: (editor) => insertBlock(editor, { type: 'toc' }) }],
};
