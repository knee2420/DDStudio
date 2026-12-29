import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('문단을 콜아웃으로 바꾼다', () => {
  expect(editMarkdown('글자\n', (editor) => editor.updateBlock(editor.document[0], { type: 'callout', props: { type: 'tip' } }))).toBe(':::callout {type="tip"}\n\n글자\n\n:::\n');
});

test.each(['> [!note]\n> 글자\n', '> [!tip]- 접힌 제목\n> 글자\n>\n> - 하나\n', '> [!warning] 제목만\n', '> [!todo] 모르는 종류\n> 글자\n'])('다른 편집기의 콜아웃은 그 모양 그대로 저장한다: %s', (markdown) => {
  expect(editMarkdown(markdown, () => {})).toBe(markdown);
  expect(editMarkdown(markdown, (editor) => expect(editor.document[0].type).toBe('callout'))).toBe(markdown);
});
test('종류를 바꾸면 머리글만 바뀐다', () => {
  expect(editMarkdown('> [!note] 제목\n> 글자\n', (editor) => editor.updateBlock(editor.document[0], { props: { type: 'tip' } }))).toBe('> [!tip] 제목\n> 글자\n');
});
test('보통 인용은 인용이다', () => {
  expect(editMarkdown('> [글](https://a.com) 과 글자\n', (editor) => expect(editor.document[0].type).toBe('quote'))).toBe('> [글](https://a.com) 과 글자\n');
});
