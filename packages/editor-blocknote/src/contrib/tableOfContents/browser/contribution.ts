import type { ViewContribution } from '../../../browser/viewContribution';
import { tocWithView } from './TableOfContentsView';

/** 목차 블록 */
export const tableOfContentsView: ViewContribution = {
  name: 'tableOfContents',
  blocks: { toc: tocWithView },
};
