import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('BlockNote에는 자르기가 없다. 밖에서 잘라 낸 파일로 바꿀 수는 있다', () => {
  expect(editMarkdown('![산](그림.png)\n', (editor) => editor.updateBlock(editor.document[0], { props: { url: 'files/crop.png' } }))).toBe('![산](files/crop.png)\n');
});

test('이미지 너비(previewWidth)를 고치면 마크다운에 함께 저장하고 다시 읽는다', () => {
  const resized = editMarkdown('![산](그림.png)\n', (editor) => editor.updateBlock(editor.document[0], { props: { previewWidth: 240 } }));
  expect(resized).toBe('![산|240](그림.png)\n');
  expect(editMarkdown(resized, (editor) => expect(editor.document[0].props).toMatchObject({ name: '산', previewWidth: 240 }))).toBe(resized);
});
