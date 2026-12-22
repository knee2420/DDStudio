import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { CharacterCount } from './CharacterCount';

/** 단어 수와 글자 수 */
export const wordCount: Contribution = {
  name: 'wordCount',
  extensions: [tiptapExtension(CharacterCount)],
};
