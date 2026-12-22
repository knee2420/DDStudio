import type { ViewContribution } from '../../../browser/viewContribution';
import { SuggestionCard } from './SuggestionCard';

/** 제안 카드 */
export const suggestionsView: ViewContribution = {
  name: 'suggestions',
  extensions: [SuggestionCard],
};
