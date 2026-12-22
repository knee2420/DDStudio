import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('화면 없이 블록을 원본으로 감싼다. 이미 있는 id면 하지 않는다', () => {
  const wrapped = editMarkdown('하나\n\n둘\n', (editor) => editor.chain().setTextSelection(1).wrapInSyncedSource('plan').run());
  expect(wrapped).toBe(':::syncedSource {#plan}\n\n하나\n\n:::\n\n둘\n');
  editMarkdown(wrapped, (editor) => {
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    expect(editor.commands.wrapInSyncedSource('plan')).toBe(false);
  });
});
