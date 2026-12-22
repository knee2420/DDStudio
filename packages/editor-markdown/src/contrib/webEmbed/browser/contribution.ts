import type { ViewContribution } from '../../../browser/viewContribution';
import { BookmarkWithView, EmbedWithView } from './WebEmbedView';

/** 북마크, 임베드 */
export const webEmbedView: ViewContribution = {
  name: 'webEmbed',
  extensions: [BookmarkWithView, EmbedWithView],
};
