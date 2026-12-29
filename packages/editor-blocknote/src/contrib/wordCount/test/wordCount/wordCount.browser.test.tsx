import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { WordCount } from '../../../../../src/react';
import { openEditor } from '../../../../../test/openEditor';

test('문서 전체를 세고, 고르면 고른 부분만 센다', async () => {
  const opened = await openEditor('하나 둘\n\n셋 👨‍👩‍👧\n', { around: (editor) => <WordCount editor={editor} /> });
  await expect.element(page.getByText('4 단어')).toBeVisible();
  await expect.element(page.getByText('7 글자 (공백 제외 5)')).toBeVisible();
  opened.select('하나');
  await expect.element(page.getByText('선택 1 단어')).toBeVisible();
  opened.editor.view.dom.blur();
  await expect.element(page.getByText('4 단어')).toBeVisible();
});
