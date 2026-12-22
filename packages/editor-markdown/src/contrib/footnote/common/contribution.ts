import type { Contribution } from '../../../common/contribution';
import { Footnote, FootnoteReference } from './Footnote';

/** 각주 */
export const footnote: Contribution = {
  name: 'footnote',
  extensions: [Footnote, FootnoteReference],
  menuItems: [{ id: 'footnote', group: 'inline', label: 'block.footnote', icon: '¹', keywords: ['footnote'], run: (editor) => editor.commands.addFootnote() }],
};
