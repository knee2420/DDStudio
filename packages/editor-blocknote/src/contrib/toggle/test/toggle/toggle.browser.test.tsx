import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('접은 채로 열리고, 단추로 펼친다. 파일은 바뀌지 않는다', async () => {
  const markdown = '<details>\n<summary>제목</summary>\n\n안의 글\n\n</details>\n';
  const opened = await openEditor(markdown);
  await expect.element(page.getByText('안의 글')).not.toBeVisible();
  // 접는 단추는 BlockNote의 것 하나다
  expect(opened.container.querySelectorAll('.dd-fold')).toHaveLength(0);
  await userEvent.click(opened.container.querySelector('.bn-toggle-button')!);
  await expect.element(page.getByText('안의 글')).toBeVisible();
  expect(opened.markdown()).toBe(markdown);
});
