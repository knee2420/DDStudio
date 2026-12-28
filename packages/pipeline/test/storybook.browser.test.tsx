import { openBook, runChecks } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());
const click = (name: string) => page.getByRole('button', { name, exact: true }).click();

it.each(['governance', 'feature-order', 'feature-flow', 'feature-recover'])('%s: 스토리북 시험이 모두 통과한다', async (slug) => {
  const { summary, failures } = await runChecks(App, slug);
  expect(failures).toEqual([]);
  expect(summary).toMatch(/실패 0$/);
});

it('끼운 단계가 보이고, 고장 난 곳부터 이어서 끝낸다', async () => {
  close = openBook(App, 'playground');
  await click('「속성 읽기」 끼우기');
  await expect.element(page.getByTestId('order')).toMatchTextContent(/파일 읽기.*속성 읽기.*블록으로 바꾸기/);
  await click('고장 내기');
  await click('돌리기');
  await expect.element(page.getByTestId('where')).toMatchTextContent('블록으로 바꾸기');
  await click('고장 고치기');
  await click('실패한 단계부터 다시');
  await expect.element(page.getByTestId('outcome')).toMatchTextContent('끝남');
  await page.screenshot({ path: '../.vitest/playground.png' });
});
