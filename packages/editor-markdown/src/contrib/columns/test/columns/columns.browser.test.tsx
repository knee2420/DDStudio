import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('블록을 오른쪽 끝에 끌어 놓으면 열이 된다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n');
  await userEvent.hover(page.getByText('둘째'));
  const target = page.getByText('첫째');
  const { width } = target.element().getBoundingClientRect();
  await userEvent.dragAndDrop(page.getByRole('button', { name: /끌어서/ }), target, { targetPosition: { x: width - 10, y: 10 } });
  await expect.poll(opened.markdown).toBe(':::columns\n\n:::column\n\n첫째\n\n:::\n\n:::column\n\n둘째\n\n:::\n\n:::\n');
});

test('열 사이를 끌면 너비가 저장된다', async () => {
  const opened = await openEditor(':::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n오른쪽\n\n:::\n\n:::\n');
  const row = opened.container.querySelector('.dd-columns')!;
  const { left, top, width } = row.getBoundingClientRect();
  const mouse = (type: string, x: number) => row.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: top + 5, bubbles: true, cancelable: true }));
  mouse('mousedown', left + width / 2);
  mouse('mousemove', left + width / 4);
  mouse('mouseup', left + width / 4);
  const widths = [...opened.markdown().matchAll(/width="(\d+)"/g)].map(([, value]) => Number(value));
  expect(widths[0] + widths[1]).toBe(100);
  expect(widths[0]).toBeLessThan(30);
});

test('빈 열에서 Backspace: 열이 하나 남으면 열 나누기를 푼다', async () => {
  const opened = await openEditor(':::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n지울 글\n\n:::\n\n:::\n');
  opened.select('지울 글');
  await userEvent.keyboard('{Backspace}{Backspace}');
  await expect.poll(opened.markdown).toBe('왼쪽\n');
});
