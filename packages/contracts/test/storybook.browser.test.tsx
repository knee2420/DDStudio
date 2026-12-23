import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close: () => void;
afterEach(() => close());

it('값을 고치면 바로 통과·거부가 바뀐다', async () => {
  close = openBook(App, 'contract-explorer');
  await expect.element(page.getByText('통과', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '틀린 예시 넣기' }).click();
  await expect.element(page.getByText('거부', { exact: true })).toBeVisible();
  await expect.element(page.getByTestId('result')).toMatchTextContent(/page/);
  await page.getByLabelText('계약 값').fill('{ 깨진 JSON');
  await expect.element(page.getByTestId('result')).toMatchTextContent(/JSON을 읽을 수 없습니다/);
});
