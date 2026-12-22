import type { ViewContribution } from '../../../browser/viewContribution';
import { TagList } from './TagList';
import './hashtag.css';

/** 태그 목록 */
export const hashtagView: ViewContribution = {
  name: 'hashtag',
  ui: TagList,
};
