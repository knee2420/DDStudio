import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('토글로 바꾸면 딸린 블록이 안에 들어간다', () => {
  expect(editMarkdown('- 제목\n  - 안\n', (editor) => editor.updateBlock(editor.document[0], { type: 'toggleListItem' }))).toBe('<details>\n<summary>제목</summary>\n\n- 안\n\n</details>\n');
});

test('목록 안의 토글과 콜아웃도 글을 지킨다', () => {
  const markdown = '- 항목\n  <details>\n  <summary>제목</summary>\n  \n  글\n  \n  둘째 **글**\n  \n  </details>\n- 다음\n  :::callout {type="note"}\n  \n  글\n  \n  :::\n';
  expect(editMarkdown(markdown, () => {})).toBe(markdown);
});

test.each(['<details open>\n<summary>펼친 것</summary>\n\n글\n\n</details>\n', '<details>\n<summary>닫히지 않은 것</summary>\n\n글\n'])('다르게 적힌 HTML은 그대로 둔다: %s', (markdown) => {
  expect(editMarkdown(markdown, () => {})).toBe(markdown);
});
