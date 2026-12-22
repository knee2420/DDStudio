import type { Contribution } from '../../../common/contribution';
import { TableOfContents, TableOfContentsBlock } from './TableOfContents';

/** 목차 */
export const tableOfContents: Contribution = {
  name: 'tableOfContents',
  extensions: [TableOfContents, TableOfContentsBlock],
  menuItems: [
    { id: 'toc', group: 'layout', label: 'block.toc', icon: '☰', keywords: ['toc', 'contents'], run: (editor) => editor.commands.insertContent({ type: 'toc' }) },
  ],
};
