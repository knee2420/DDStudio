import type { ViewContribution } from '../../../browser/viewContribution';
import { MentionWithCompletion } from './MentionCompletion';

/** 멘션 목록 */
export const mentionView: ViewContribution = {
  name: 'mention',
  extensions: [MentionWithCompletion],
};
