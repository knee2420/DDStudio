import type { Contribution } from '../../../common/DocumentEditor';
import { StoredWikilink, TypedWikilink, wikilinkContent } from './Wikilink';

/** 문서 링크 */
export const wikilink: Contribution = {
  name: 'wikilink',
  inlineContents: { wikilink: wikilinkContent },
  storage: [StoredWikilink, TypedWikilink],
};
