import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('누르기 전에는 띄우지 않고, 닫으면 걷는다. 웹 주소가 아니면 띄울 수 없다', async () => {
  const opened = await openEditor(':::embed {url="https://example.com"} :::\n\n:::embed {url="javascript:alert(1)"} :::\n');
  const frames = () => [...opened.container.querySelectorAll('iframe')].map((frame) => frame.src);
  const saved = opened.markdown();
  await expect.element(page.getByRole('button', { name: '웹 페이지 열기 example.com' })).toBeVisible();
  expect(page.getByRole('button', { name: '웹 페이지 열기 example.com' }).elements()).toHaveLength(1);
  expect(frames()).toEqual([]);
  await userEvent.click(page.getByRole('button', { name: '웹 페이지 열기 example.com' }));
  await expect.poll(frames).toEqual(['https://example.com/']);
  await userEvent.click(page.getByRole('button', { name: '닫기' }));
  await expect.poll(frames).toEqual([]);
  expect(opened.markdown()).toBe(saved);
});
