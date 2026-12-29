import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it('매니저를 불러 받은 초안을 본문에 넣고, 다시 뺀다', async () => {
  close = openBook(App, 'playground');
  await userEvent.click(page.getByLabelText('댓글 쓰기'));
  await userEvent.keyboard('@리서');
  await page.getByRole('button', { name: '@리서치 매니저' }).click();
  await userEvent.click(page.getByLabelText('댓글 쓰기'));
  await userEvent.keyboard('{End}근거?');
  await page.getByRole('button', { name: '달기' }).click();
  await page.getByRole('button', { name: '본문에 채택' }).click();
  await expect.element(page.getByTestId('sentence')).toMatchTextContent('매출이 12% 늘었다.');
  await page.getByRole('button', { name: '채택 취소' }).click();
  await expect.element(page.getByTestId('sentence')).toMatchTextContent('매출이 늘었다.');
});
