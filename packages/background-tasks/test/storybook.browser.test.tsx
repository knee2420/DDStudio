import { callApi } from 'dev-book';
import { openBook } from 'dev-book/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
const click = (name: string | RegExp) => page.getByRole('button', { name, exact: true }).click();
const job = (name: string) => page.getByRole('region', { name, exact: true });
const reset = () => callApi('/api/tasks', 'sandbox', { on: false });
beforeEach(reset);
afterEach(async () => {
  close();
  await reset();
});

it('URL 30개를 맡기고, 로그인한 뒤 안 된 것만 다시 한다', async () => {
  close = openBook(App, 'console');
  await click('URL 30개 읽기');
  const counts = job('URL 30개 읽기').getByTestId('counts');
  await expect.element(counts, { timeout: 15_000 }).toMatchTextContent('됨 25 · 일부만 됨 1 · 안 됨 4');
  await expect.element(page.getByTestId('heard')).toMatchTextContent(/끝남\. 됨 25/);
  await click('로그인하기');
  await click('URL 30개 읽기 안 된 것만 다시');
  await expect.element(counts, { timeout: 15_000 }).toMatchTextContent('됨 27 · 일부만 됨 1 · 안 됨 2');
});

it('메인 하나를 멈추면 그 보조만 멈추고 나머지는 끝난다', async () => {
  close = openBook(App, 'console');
  await click('메인 둘과 보조 여섯');
  await expect.element(page.getByRole('button', { name: '국내 멈추기' }).first()).toBeVisible();
  await click('시장 조사 멈추기');
  await expect.element(job('메인 둘이 나눠 조사').getByTestId('counts').first(), { timeout: 15_000 }).toMatchTextContent('됨 1 · 멈춤 1');
});

it('앱이 갑자기 꺼져도 긴 PDF를 이어서 끝낸다', async () => {
  close = openBook(App, 'console');
  await click('긴 PDF에서 덱 뽑기');
  await expect.element(job('쪽 읽기').getByTestId('counts'), { timeout: 15_000 }).toMatchTextContent(/일부만 됨 [1-6]/);
  await click('앱이 갑자기 꺼짐');
  await expect.element(page.getByTestId('heard')).toMatchTextContent(/앱을 다시 켬\. 이어서 1개/);
  await expect.element(page.getByTestId('heard'), { timeout: 20_000 }).toMatchTextContent(/지식 덱」 끝남/);
});

it('묻는 일은 답하면 끝난다', async () => {
  close = openBook(App, 'console');
  await click('사람에게 묻기');
  await expect.element(page.getByText('표로 쓸까요, 글로 쓸까요?', { exact: true })).toBeVisible();
  await click('글로');
  await expect.element(job('보고서 형식 정하기').getByTestId('counts')).toMatchTextContent('됨 1');
});

it('격리할 곳이 없으면 코드 실행을 거절하고, 있으면 돌린다', async () => {
  close = openBook(App, 'console');
  await click('코드 실행');
  await expect.element(page.getByRole('alert')).toMatchTextContent(/격리해서 돌릴 곳이 없어/);
  await click('격리할 곳 두기');
  await expect.element(page.getByRole('button', { name: '격리할 곳 없애기' })).toBeVisible();
  await click('코드 실행');
  await expect.element(job('합계 구하기')).toMatchTextContent(/됨.*16/);
});

it('등록된 도구와 규칙이 보인다', async () => {
  close = openBook(App, 'registry');
  await expect.element(page.getByTestId('code.run')).toMatchTextContent(/격리할 곳이 없음/);
  await expect.element(page.getByTestId('web.read')).toMatchTextContent(/묶음마다 2개/);
});

it('시나리오를 실행하면 기대와 실제를 비교해 판정한다', async () => {
  close = openBook(App, 'scenarios');
  await click('메인이 자리를 다 차지해도 보조가 돈다 실행');
  await expect.element(page.getByTestId('team-no-deadlock')).toMatchTextContent(/통과.*막히지 않고 모두 끝난다/);
  await expect.element(page.getByTestId('summary')).toMatchTextContent('40개 중 통과 1 · 실패 0');
});
