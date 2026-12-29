import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { InlineSuggestion } from './InlineSuggestion';

/** 커서 뒤의 회색 제안 */
export const inlineSuggestion: Contribution = {
  name: 'inlineSuggestion',
  extensions: [tiptapExtension(InlineSuggestion)],
};
