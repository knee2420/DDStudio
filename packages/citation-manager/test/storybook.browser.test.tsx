import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it('인용을 넣고 양식을 바꾸면 본문과 참고문헌이 함께 바뀐다', async () => {
  close = openBook(App, 'playground');
  await page.getByRole('button', { name: '(배재훈, 2020) 넣기' }).click();
  await page.getByRole('button', { name: '참고문헌 넣기' }).click();
  await expect.element(page.getByTestId('labels')).toMatchTextContent('(배재훈, 2020)');
  await page.getByRole('button', { name: 'IEEE' }).click();
  await expect.element(page.getByTestId('labels')).toMatchTextContent('[1]');
  await expect.element(page.getByTestId('document')).toMatchTextContent(/참고문헌[\s\S]*\\\[1\\\] 배재훈/);
});
