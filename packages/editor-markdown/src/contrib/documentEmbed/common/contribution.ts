import type { Contribution } from '../../../common/contribution';
import { DocumentEmbed } from './DocumentEmbed';

/** 문서 넣기 */
export const documentEmbed: Contribution = {
  name: 'documentEmbed',
  extensions: [DocumentEmbed],
};
