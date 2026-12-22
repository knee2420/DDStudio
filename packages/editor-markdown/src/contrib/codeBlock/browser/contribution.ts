import type { ViewContribution } from '../../../browser/viewContribution';
import { CodeBlockWithView } from './CodeBlockView';

/** 코드 블록 */
export const codeBlockView: ViewContribution = {
  name: 'codeBlock',
  extensions: [CodeBlockWithView],
};
