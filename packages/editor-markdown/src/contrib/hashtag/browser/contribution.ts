import type { ViewContribution } from '../../../browser/viewContribution';
import { HashtagCompletion } from './HashtagCompletion';

/** 태그 목록 */
export const hashtagView: ViewContribution = {
  name: 'hashtag',
  extensions: [HashtagCompletion],
};
