import type { ViewContribution } from '../../../browser/viewContribution';
import { TableOfContentsBlockWithView } from './TableOfContentsView';

/** 목차 블록 */
export const tableOfContentsView: ViewContribution = {
  name: 'tableOfContents',
  extensions: [TableOfContentsBlockWithView],
};
