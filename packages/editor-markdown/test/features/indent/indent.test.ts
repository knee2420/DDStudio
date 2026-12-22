import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('들여쓰기', () => {
  test('목록 항목을 한 단계 안으로 옮긴다', () => {
    expect(
      editMarkdown('- 하나\n- 둘\n', (editor) =>
        editor.chain().setTextSelection(editor.state.doc.content.size - 3).sinkListItem('listItem').run(),
      ),
    ).toBe('- 하나\n  - 둘\n');
  });

  test('한 단계 밖으로 옮긴다', () => {
    expect(
      editMarkdown('- 하나\n  - 둘\n', (editor) =>
        editor.chain().setTextSelection(editor.state.doc.content.size - 5).liftListItem('listItem').run(),
      ),
    ).toBe('- 하나\n- 둘\n');
  });
});
