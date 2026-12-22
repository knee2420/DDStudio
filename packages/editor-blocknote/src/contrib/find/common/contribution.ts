import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { FindReplace } from './FindReplace';

/** 찾기와 바꾸기 */
export const find: Contribution = {
  name: 'find',
  extensions: [tiptapExtension(FindReplace)],
};
