import type { Contribution } from '../../../common/contribution';
import { CharacterCount } from './CharacterCount';

/** 단어 수와 글자 수 */
export const wordCount: Contribution = {
  name: 'wordCount',
  extensions: [CharacterCount],
};
