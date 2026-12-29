import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { WordCount } from '../../../../../src/react';
import { openEditor } from '../../../../../test/openEditor';

test('문단마다 센 것을 더해도 한 번에 센 것과 같고, 고친 뒤에도 맞는다', async () => {
  const markdown = '# 제목 하나\n\n글 **굵게** 👨‍👩‍👧 [[링크]]\n\n- 목록 하나\n  - 안쪽 둘\n\n---\n\n![](a.png)\n\n| 가 | 나 |\n| --- | --- |\n| 다 라 | 마 |\n';
  const opened = await openEditor(markdown, { around: (editor) => <WordCount editor={editor} /> });
  const check = async () => {
    const { storage, state } = opened.editor._tiptapEditor;
    const words = storage.characterCount.words({ node: state.doc });
    const characters = storage.characterCount.characters({ node: state.doc });
    await expect.element(page.getByText(`${words} 단어`, { exact: true })).toBeVisible();
    await expect.element(page.getByText(new RegExp(`^${characters} 글자`))).toBeVisible();
  };
  await check();
  opened.editor.commands.insertContentAt(3, '더한 글 ');
  await check();
});

test('문서 전체를 세고, 고르면 고른 부분만 센다', async () => {
  const opened = await openEditor('하나 둘\n\n셋 👨‍👩‍👧\n', { around: (editor) => <WordCount editor={editor} /> });
  await expect.element(page.getByText('4 단어')).toBeVisible();
  await expect.element(page.getByText('7 글자 (공백 제외 5)')).toBeVisible();
  opened.select('하나');
  await expect.element(page.getByText('선택 1 단어')).toBeVisible();
  opened.editor.view.dom.blur();
  await expect.element(page.getByText('4 단어')).toBeVisible();
});
