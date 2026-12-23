import { callApi } from 'dev-book';
import { openBook } from 'dev-book/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close: () => void;
beforeEach(async () => {
  await callApi('/api/process', 'reset');
  close = openBook(App, 'process-console');
});
afterEach(async () => {
  close();
  await callApi('/api/process', 'reset');
});

it('화면에서 실제 프로세스를 띄우고, 죽이면 다시 살아난다', async () => {
  const state = page.getByTestId('state');
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();

  await click('시작');
  await expect.element(state).toMatchTextContent('running');
  await click('값 주고받기');
  await expect.element(page.getByTestId('trace')).toMatchTextContent(/하세요/);

  await click('갑자기 죽이기');
  await expect.element(page.getByTestId('details')).toMatchTextContent(/재시작 1회 · 마지막 종료 코드 7/);
  await expect.element(state).toMatchTextContent('running');
  await expect.element(page.getByTestId('history')).toMatchTextContent(/restarting/);

  await click('정지');
  await expect.element(state).toMatchTextContent('stopped');
});
