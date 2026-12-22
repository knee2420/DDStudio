import type { Contribution } from '../../../common/contribution';
import { CodeBlock } from './CodeBlock';

/** 코드 블록 */
export const codeBlock: Contribution = {
  name: 'codeBlock',
  extensions: [CodeBlock],
  menuItems: [
    { id: 'codeBlock', group: 'text', label: 'block.codeBlock', icon: '{ }', keywords: ['code'], turnInto: true, run: (editor) => editor.commands.setCodeBlock() },
  ],
};
