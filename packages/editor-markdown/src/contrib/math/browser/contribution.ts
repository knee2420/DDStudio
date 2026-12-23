import type { ViewContribution } from '../../../browser/viewContribution';
import { BlockMathWithView, InlineMathWithView } from './MathView';

/** 수식 블록, 문장 속 수식 */
export const mathView: ViewContribution = {
  name: 'math',
  extensions: [BlockMathWithView, InlineMathWithView],
};
