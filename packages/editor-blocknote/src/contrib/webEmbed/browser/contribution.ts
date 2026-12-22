import type { ViewContribution } from '../../../browser/viewContribution';
import { bookmarkWithView, embedWithView, setBookmarkAddress, setEmbedAddress } from './WebEmbedView';

/** 북마크, 임베드 */
export const webEmbedView: ViewContribution = {
  name: 'webEmbed',
  blocks: { bookmark: bookmarkWithView, embed: embedWithView },
  onAddress: { bookmark: (editor, id, address) => void setBookmarkAddress(editor, id, address), embed: setEmbedAddress },
};
