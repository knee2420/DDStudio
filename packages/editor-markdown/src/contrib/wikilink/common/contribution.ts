import type { Contribution } from '../../../common/contribution';
import { Wikilink } from './Wikilink';

/** 문서 링크 */
export const wikilink: Contribution = {
  name: 'wikilink',
  extensions: [Wikilink],
};
