import type { ViewContribution } from '../../../browser/viewContribution';
import { HashtagCompletion } from './HashtagCompletion';
import './hashtag.css';

/** 태그 목록 */
export const hashtagView: ViewContribution = {
  name: 'hashtag',
  extensions: [HashtagCompletion],
};
