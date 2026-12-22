import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';

const handle = () => page.getByRole('button', { name: '블록 메뉴 열기' });

test('끌어서 옮긴다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n\n셋째\n');
  await userEvent.hover(page.getByText('셋째'));
  await userEvent.dragAndDrop(handle(), page.getByText('첫째'), { targetPosition: { x: 5, y: 2 }, steps: 5 });
  await expect.poll(opened.markdown).toBe('셋째\n\n첫째\n\n둘째\n');
});

test('목록의 항목 하나를 지운다', async () => {
  const opened = await openEditor('- 하나\n- 둘\n- 셋\n');
  await userEvent.hover(page.getByText('둘'));
  await userEvent.click(handle());
  await userEvent.click(page.getByRole('menuitem', { name: '삭제' }));
  await expect.poll(opened.markdown).toBe('- 하나\n- 셋\n');
});

test('읽기 전용이면 뜨지 않는다', async () => {
  await openEditor('첫째\n', { editable: false });
  await userEvent.hover(page.getByText('첫째'));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(handle().elements()).toHaveLength(0);
});
