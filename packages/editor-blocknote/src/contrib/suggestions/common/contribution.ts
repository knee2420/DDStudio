import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { Insertion, Deletion, Modification, SuggestedEdits } from './SuggestedEdits';

const marks = [Insertion, Deletion, Modification];

/** 편집 제안 */
export const suggestions: Contribution = {
  name: 'suggestions',
  syntax: [
    { name: 'insertion', title: '추가 제안', kind: 'text', example: '앞 {++추가++} 뒤' },
    { name: 'deletion', title: '삭제 제안', kind: 'text', example: '앞 {--삭제--} 뒤' },
  ],
  extensions: [tiptapExtension(SuggestedEdits, ...marks)],
  storage: marks,
};
