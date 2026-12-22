import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';
import { TABLE } from '../editTable';

/** 손잡이는 행, 열 순서로 놓인다 */
test.each([
  ['행', 0, '아래에 행 1개 추가', [3, 2]],
  ['열', 1, '오른쪽에 열 1개 추가', [2, 3]],
] as const)('셀에 마우스를 올리면 나오는 손잡이로 %s을 추가한다', async (_name, handle, item, size) => {
  const { container } = await openEditor(TABLE);
  await userEvent.hover(page.getByText('d', { exact: true }));
  await expect.poll(() => document.querySelectorAll('.bn-table-handle').length).toBe(2);
  await userEvent.click(document.querySelectorAll('.bn-table-handle')[handle]);
  await userEvent.click(page.getByRole('menuitem', { name: item }));
  await expect.poll(() => [container.querySelectorAll('tr').length, container.querySelectorAll('tr:first-child > *').length]).toEqual(size);
});
