import type { ViewContribution } from '../../../browser/viewContribution';
import { MentionWithCompletion } from './MentionCompletion';
import './mention.css';

/** 멘션 목록 */
export const mentionView: ViewContribution = {
  name: 'mention',
  extensions: [MentionWithCompletion],
};
