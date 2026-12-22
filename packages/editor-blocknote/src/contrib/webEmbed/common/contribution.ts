import { insertFileBlock } from '../../../common/blockActions';
import { addressRules, blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { bookmarkConfig, embedConfig, StoredBookmark, StoredEmbed } from './WebEmbed';

/** 북마크, 임베드 */
export const webEmbed: Contribution = {
  name: 'webEmbed',
  blocks: { bookmark: blockWithoutView(bookmarkConfig, addressRules), embed: blockWithoutView(embedConfig, addressRules) },
  storage: [StoredBookmark, StoredEmbed],
  menuItems: [
    { id: 'bookmark', group: 'media', label: 'block.bookmark', icon: '🔖', keywords: ['bookmark', 'link'], run: (editor) => insertFileBlock(editor, 'bookmark') },
    { id: 'embed', group: 'media', label: 'block.embed', icon: '⧉', keywords: ['embed', 'iframe'], run: (editor) => insertFileBlock(editor, 'embed') },
  ],
};
