import type { Contribution } from '../../../common/DocumentEditor';
import { turnIntoPage } from './turnIntoPage';
import { StoredWikilink, TypedWikilink, wikilinkContent } from './Wikilink';

/** 문서 링크 */
export const wikilink: Contribution = {
  name: 'wikilink',
  syntax: [
    {
      name: 'wikilink', title: '문서 링크', kind: 'inline',
      example: '[wikilink target="문서" heading="제목" label="보일 글"]',
      attributes: { target: { required: true }, heading: {}, label: {} },
      alternates: ['[[문서#제목|보일 글]]', '글 사이의 ![[그림.png|120]]'],
    },
  ],
  inlineContents: { wikilink: wikilinkContent },
  storage: [StoredWikilink, TypedWikilink],
  menuItems: [{ id: 'page', group: 'text', label: 'block.page', icon: '▤', keywords: ['page', '페이지', '문서'], isShown: ({ services }) => services.createDocument !== undefined, turnInto: (editor) => void turnIntoPage(editor), run: (editor) => void turnIntoPage(editor) }],
};
