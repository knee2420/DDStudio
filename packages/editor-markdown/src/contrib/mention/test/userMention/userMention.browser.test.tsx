import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('@를 치면 사용자 목록이 뜨고, 고르면 멘션이 된다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('@홍');
  await expect.element(page.getByRole('option', { name: '홍길동' })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe('[@ id="hong" label="홍길동"]\n');
});

test('에이전트도 같은 목록에서 고른다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('@조사');
  await expect.element(page.getByRole('option', { name: /조사 에이전트/ })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe('[@ id="research" label="조사 에이전트"]\n');
});

test('@로 문서를 찾아 고르면 문서 링크가 된다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('@회의');
  await expect.element(page.getByRole('option', { name: '회의록' })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe('[wikilink target="회의록"]\n');
});
