import type { Contribution } from '../../../common/DocumentEditor';
import { turnIntoPage } from './turnIntoPage';
import { StoredWikilink, TypedWikilink, wikilinkContent } from './Wikilink';

/** 문서 링크 */
export const wikilink: Contribution = {
  name: 'wikilink',
  inlineContents: { wikilink: wikilinkContent },
  storage: [StoredWikilink, TypedWikilink],
  menuItems: [{ id: 'page', group: 'text', label: 'block.page', icon: '▤', keywords: ['page', '페이지', '문서'], isShown: ({ services }) => services.createDocument !== undefined, turnInto: (editor) => void turnIntoPage(editor), run: (editor) => void turnIntoPage(editor) }],
};
