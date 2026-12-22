import type { Contribution } from '../../../common/contribution';
import { Bookmark } from './Bookmark';
import { Embed } from './Embed';

/** 북마크, 임베드 */
export const webEmbed: Contribution = {
  name: 'webEmbed',
  extensions: [Bookmark, Embed],
  menuItems: [
    { id: 'bookmark', group: 'media', label: 'block.bookmark', icon: '🔖', keywords: ['bookmark', 'link'], run: (editor) => editor.commands.insertContent({ type: 'bookmark' }) },
    { id: 'embed', group: 'media', label: 'block.embed', icon: '⧉', keywords: ['embed', 'iframe'], run: (editor) => editor.commands.insertContent({ type: 'embed' }) },
  ],
};
