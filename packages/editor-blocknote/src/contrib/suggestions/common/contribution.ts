import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { Insertion, Deletion, Modification, SuggestedEdits } from './SuggestedEdits';

const marks = [Insertion, Deletion, Modification];

/** 편집 제안 */
export const suggestions: Contribution = {
  name: 'suggestions',
  extensions: [tiptapExtension(SuggestedEdits, ...marks)],
  storage: marks,
};
