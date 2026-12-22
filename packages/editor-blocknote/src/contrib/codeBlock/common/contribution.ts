import type { Contribution } from '../../../common/DocumentEditor';
import { codeColors, createCodeBlock, StoredCodeBlock } from './CodeBlock';

/** 코드 블록 */
export const codeBlock: Contribution = {
  name: 'codeBlock',
  blocks: { codeBlock: createCodeBlock() },
  extensions: [codeColors],
  storage: [StoredCodeBlock],
};
