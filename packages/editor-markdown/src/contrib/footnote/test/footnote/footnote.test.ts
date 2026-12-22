import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('화면 없이 각주를 넣고 내용을 쓴다', () => {
  expect(
    editMarkdown('본문 끝\n', (editor) => editor.chain().setTextSelection(3).addFootnote().insertContent({ type: 'text', text: '설명' }).run()),
  ).toBe('본문[^1] 끝\n\n[^1]: 설명\n');
});
