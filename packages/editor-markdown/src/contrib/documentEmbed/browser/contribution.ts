import type { ViewContribution } from '../../../browser/viewContribution';
import { DocumentEmbedWithView } from './DocumentEmbedView';

/** 문서 넣기 */
export const documentEmbedView: ViewContribution = {
  name: 'documentEmbed',
  extensions: [DocumentEmbedWithView],
};
