import type { ViewContribution } from '../../../browser/viewContribution';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { InlineSuggestionView } from './InlineSuggestionView';

/** 회색 제안을 그린다 */
export const inlineSuggestionView: ViewContribution = {
  name: 'inlineSuggestion',
  extensions: [tiptapExtension(InlineSuggestionView)],
};
