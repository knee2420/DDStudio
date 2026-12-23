import type { Contribution } from '../../../common/contribution';
import { insertAtom } from '../../../common/insertAtom';
import { Diagram } from './Diagram';

/** 도표 */
export const diagram: Contribution = {
  name: 'diagram',
  extensions: [Diagram],
  menuItems: [
    { id: 'diagram', group: 'media', label: 'block.diagram', icon: '◇', keywords: ['diagram', 'mermaid', 'flowchart', 'chart', '다이어그램', '순서도'], run: (editor) => insertAtom(editor, { type: 'diagram' }) },
  ],
};
