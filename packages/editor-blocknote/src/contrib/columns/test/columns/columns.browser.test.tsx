import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('저장된 너비대로 나란히 놓인다', async () => {
  await openEditor(':::columns\n\n:::column {width="25"}\n\n왼쪽\n\n:::\n\n:::column {width="75"}\n\n오른쪽\n\n:::\n\n:::\n');
  const [left, right] = ['왼쪽', '오른쪽'].map((text) => page.getByText(text, { exact: true }).element().closest('.dd-column')!.getBoundingClientRect());
  expect(left.top).toBe(right.top);
  expect(right.width / left.width).toBeCloseTo(3, 1);
});

test('빈 열에서 Backspace: 열이 하나 남으면 열 나누기를 푼다', async () => {
  const opened = await openEditor(':::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n지울 글\n\n:::\n\n:::\n');
  opened.select('지울 글');
  await userEvent.keyboard('{Backspace}{Backspace}');
  await expect.poll(opened.markdown).toBe('왼쪽\n');
});
