import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { documentEmbedConfig, documentEmbedInput, StoredDocumentEmbed, TypedDocumentEmbed } from './DocumentEmbed';

/** 문서 넣기 */
export const documentEmbed: Contribution = {
  name: 'documentEmbed',
  blocks: { documentEmbed: blockWithoutView(documentEmbedConfig) },
  extensions: [documentEmbedInput],
  storage: [StoredDocumentEmbed, TypedDocumentEmbed],
};
