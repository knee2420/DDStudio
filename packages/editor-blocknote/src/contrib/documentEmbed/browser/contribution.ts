import type { ViewContribution } from '../../../browser/viewContribution';
import { documentEmbedWithView } from './DocumentEmbedView';

/** 문서 넣기 */
export const documentEmbedView: ViewContribution = {
  name: 'documentEmbed',
  blocks: { documentEmbed: documentEmbedWithView },
};
