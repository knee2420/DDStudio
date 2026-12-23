import { callApi } from 'dev-book';
import { openBook } from 'dev-book/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close: () => void;
beforeEach(() => void (close = openBook(App, 'runtime-console')));
afterEach(async () => {
  close();
  await callApi('/api/runtime', 'cancel');
});
const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
const state = page.getByTestId('state');

it.each(['scripted', 'google-adk'])('%s: 허용하면 메모가 바뀐다', async (id) => {
  await click(`${id} 실행`);
  await expect.element(page.getByRole('alert'), { timeout: 30_000 }).toMatchTextContent(/write_note/);
  await expect.element(page.getByTestId('note')).toMatchTextContent('# 옛 제목');
  await click('허용');
  await expect.element(page.getByTestId('note')).toMatchTextContent('# 새 제목');
  await expect.element(state).toMatchTextContent('done');
  await expect.element(page.getByTestId('answer')).toMatchTextContent('메모를 읽어 볼게요. 제목을 고치겠습니다. 끝났습니다.');
});

it('승인을 기다릴 때 취소하면 메모가 그대로다', async () => {
  await click('scripted 실행');
  await expect.element(page.getByRole('alert')).toBeVisible();
  await click('취소');
  await expect.element(state).toMatchTextContent('cancelled');
  await expect.element(page.getByTestId('note')).toMatchTextContent('# 옛 제목');
});
