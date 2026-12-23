import type { ViewContribution } from '../../../browser/viewContribution';
import { DiagramWithView } from './DiagramView';

/** 도표 */
export const diagramView: ViewContribution = {
  name: 'diagram',
  extensions: [DiagramWithView],
};
