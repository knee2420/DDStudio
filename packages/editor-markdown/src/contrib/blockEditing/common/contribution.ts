import type { Contribution } from '../../../common/contribution';
import { BlockCommands } from './BlockCommands';

/** 블록 이동, 복제, 삭제 */
export const blockEditing: Contribution = {
  name: 'blockEditing',
  extensions: [BlockCommands],
  menuItems: [
    { id: 'duplicate', group: 'action', label: 'action.duplicate', icon: '⧉', keywords: ['duplicate', 'copy'], run: (editor) => editor.commands.duplicateBlock() },
    { id: 'moveUp', group: 'action', label: 'action.moveUp', icon: '↑', keywords: ['move', 'up'], run: (editor) => editor.commands.moveBlockUp() },
    { id: 'moveDown', group: 'action', label: 'action.moveDown', icon: '↓', keywords: ['move', 'down'], run: (editor) => editor.commands.moveBlockDown() },
    { id: 'delete', group: 'action', label: 'action.delete', icon: '×', keywords: ['delete', 'remove'], run: (editor) => editor.commands.deleteBlock() },
  ],
};
