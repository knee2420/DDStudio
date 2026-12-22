import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('BlockNote에는 자르기가 없다. 밖에서 잘라 낸 파일로 바꿀 수는 있다', () => {
  expect(editMarkdown('![산](그림.png)\n', (editor) => editor.updateBlock(editor.document[0], { props: { url: 'files/crop.png' } }))).toBe('![산](files/crop.png)\n');
});
