import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it('표본을 누르면 읽은 글이 보인다', async () => {
  close = openBook(App, 'playground');
  await page.getByRole('button', { name: '보고서.docx' }).click();
  await expect.element(page.getByText(/12% 늘었다/)).toBeVisible();
  await page.getByRole('button', { name: '발표.pptx' }).click();
  await expect.element(page.getByText(/발표자 메모/)).toBeVisible();
});
