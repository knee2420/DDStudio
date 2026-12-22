import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('[[를 치면 문서 목록이 뜨고, 고르면 링크가 된다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('[[[[여행');
  await expect.element(page.getByRole('option', { name: /여행 계획/ })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe('[wikilink target="여행 계획"]\n');
});

test('끝까지 쳐도 링크가 된다. 앞의 글은 그대로다', async () => {
  const opened = await openEditor('앞\n');
  opened.cursorAfter('앞');
  await userEvent.keyboard('[[[[없는 문서]]');
  await expect.poll(opened.markdown).toBe('앞[wikilink target="없는 문서"]\n');
});

test('누르면 문서를 연다', async () => {
  const opened = await openEditor('글 [wikilink target="여행 계획"] 글\n');
  await userEvent.click(page.getByText('여행 계획'));
  expect(opened.services.calls).toEqual(['문서 열기: 여행 계획']);
});
