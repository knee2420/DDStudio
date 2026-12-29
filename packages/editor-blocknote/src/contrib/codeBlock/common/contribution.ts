import { insertBlock } from '../../../common/blockActions';
import type { Contribution } from '../../../common/DocumentEditor';
import { codeColors, createCodeBlock, StoredCodeBlock } from './CodeBlock';

/** 코드 블록 */
export const codeBlock: Contribution = {
  name: 'codeBlock',
  blocks: { codeBlock: createCodeBlock() },
  extensions: [codeColors],
  storage: [StoredCodeBlock],
  menuItems: [{ id: 'codeBlock', group: 'text', label: 'block.codeBlock', icon: '</>', keywords: ['code'], turnInto: 'codeBlock', isInSlashMenu: true, run: (editor) => insertBlock(editor, { type: 'codeBlock' }) }],
};
