import type { ViewContribution } from '../../../browser/viewContribution';
import { calloutWithView } from './CalloutView';

/** 콜아웃 */
export const calloutView: ViewContribution = {
  name: 'callout',
  blocks: { callout: calloutWithView },
};
