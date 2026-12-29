import type { ViewContribution } from '../../../browser/viewContribution';
import { mathWithView } from './MathView';

/** 수식 블록 */
export const mathView: ViewContribution = { name: 'math', blocks: { mathBlock: mathWithView } };
