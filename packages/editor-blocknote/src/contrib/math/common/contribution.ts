import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { insertMath, mathConfig, mathInput, mathRules, readMath, writeMath } from './Math';

/** 수식 블록. 문장 안의 `$…$`는 notation이 그린다 */
export const math: Contribution = {
  name: 'math',
  blocks: { mathBlock: blockWithoutView(mathConfig, mathRules) },
  extensions: [mathInput],
  storageRules: { read: { rawBlock: readMath }, write: { mathBlock: writeMath } },
  menuItems: [{ id: 'math', group: 'text', label: 'block.math', icon: '∑', keywords: ['math', 'equation', 'latex', '공식'], turnInto: 'mathBlock', run: insertMath }],
};
