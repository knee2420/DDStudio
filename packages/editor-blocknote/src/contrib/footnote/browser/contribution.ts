import type { ViewContribution } from '../../../browser/viewContribution';
import { footnoteWithView } from './FootnoteView';

/** 각주 */
export const footnoteView: ViewContribution = {
  name: 'footnote',
  blocks: { footnote: footnoteWithView },
};
