import type { Contribution } from '../../../common/contribution';
import { insertAtom } from '../../../common/insertAtom';
import { BlockMath, InlineMath } from './Math';

/** 수식 블록, 문장 속 수식 */
export const math: Contribution = {
  name: 'math',
  extensions: [BlockMath, InlineMath],
  menuItems: [
    { id: 'blockMath', group: 'text', label: 'block.math', icon: '∑', keywords: ['math', 'equation', 'latex', '수학'], run: (editor) => insertAtom(editor, { type: 'blockMath' }) },
    { id: 'inlineMath', group: 'inline', label: 'block.inlineMath', icon: '√x', keywords: ['math', 'equation', 'latex', '수학', '인라인'], onText: true, run: (editor) => editor.commands.setInlineMath() },
  ],
};
