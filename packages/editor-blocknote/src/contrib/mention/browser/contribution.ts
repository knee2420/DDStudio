import type { ViewContribution } from '../../../browser/viewContribution';
import { MentionList } from './MentionList';
import './mention.css';

/** 멘션 목록 */
export const mentionView: ViewContribution = {
  name: 'mention',
  ui: MentionList,
};
