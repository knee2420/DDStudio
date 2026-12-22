import type { Contribution } from '../../../common/contribution';
import { Insertion, Deletion, Modification, SuggestedEdits } from './SuggestedEdits';

/** 편집 제안 */
export const suggestions: Contribution = {
  name: 'suggestions',
  extensions: [Insertion, Deletion, Modification, SuggestedEdits],
};
