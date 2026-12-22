import { Extension } from '@tiptap/core';

/** 제목이나 인용의 맨 앞에서 Backspace를 누르면 윗줄에 붙이기 전에 먼저 일반 글로 바꾼다 */
export const BlockBackspace = Extension.create({
  name: 'blockBackspace',
  // 엔진의 기본 Backspace보다 먼저 본다
  priority: 200,
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { empty, $from } = editor.state.selection;
        if (!empty || $from.parentOffset > 0) return false;
        // `### `처럼 방금 바뀐 것이면 친 글자로 되돌리는 것이 먼저다
        if (editor.commands.undoInputRule()) return true;
        if ($from.parent.type.name === 'heading') return editor.commands.setParagraph();
        const quoted = $from.depth > 1 && $from.node(-1).type.name === 'blockquote' && $from.index(-1) === 0;
        return quoted && editor.commands.lift('blockquote');
      },
    };
  },
});
