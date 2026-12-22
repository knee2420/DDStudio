import type { ViewContribution } from '../../../browser/viewContribution';
import { CalloutWithView } from './CalloutView';

/** 콜아웃 */
export const calloutView: ViewContribution = {
  name: 'callout',
  extensions: [CalloutWithView],
};
