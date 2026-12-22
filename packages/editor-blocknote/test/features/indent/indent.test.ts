import { describe, expect, test } from 'vitest';
import { before, editMarkdown } from '../../editMarkdown';

describe('들여쓰기', () => {
  test('목록 항목을 한 단계 안으로 옮긴다', () => {
    expect(
      editMarkdown('- 하나\n- 둘\n', (editor) => {
        editor.commands.setTextSelection(before(editor, '둘'));
        editor.nestBlock();
      }),
    ).toBe('- 하나\n  - 둘\n');
  });

  test('한 단계 밖으로 옮긴다', () => {
    expect(
      editMarkdown('- 하나\n  - 둘\n', (editor) => {
        editor.commands.setTextSelection(before(editor, '둘'));
        editor.unnestBlock();
      }),
    ).toBe('- 하나\n- 둘\n');
  });

  // BlockNote는 어느 블록 아래에나 들여 쓴다. Markdown에는 그 표기가 없어서 글만 남는다
  test.each([
    ['문단', '하나\n\n둘\n'],
    ['제목', '## 하나\n\n둘\n'],
    ['이미지', '![하나](a.png)\n\n둘\n'],
  ])('%s 아래에 들여 쓴 글은 저장하면 바로 아래의 글이 된다', (_name, markdown) => {
    expect(
      editMarkdown(markdown, (editor) => {
        editor.commands.setTextSelection(before(editor, '둘'));
        editor.nestBlock();
        expect(editor.document).toHaveLength(1);
      }),
    ).toBe(markdown);
  });
});
