import { callApi } from 'dev-book';
import { openBook } from 'dev-book/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
const reset = () => Promise.all(['reset', 'cancelReset', 'teamReset'].map((method) => callApi('/api/process', method)));
const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
beforeEach(reset);
afterEach(async () => {
  close();
  await reset();
});

it('화면에서 실제 프로세스를 띄우고, 죽이면 다시 살아난다', async () => {
  close = openBook(App, 'process-console');
  const state = page.getByTestId('state');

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

it('역할 설명에서 각 시험으로 갈 수 있다', async () => {
  close = openBook(App, 'overview');
  await expect.element(page.getByRole('heading', { name: '맡는 것과 맡지 않는 것' })).toBeVisible();
  await page.getByRole('link', { name: '재시작 규칙' }).last().click();
  await expect.element(page.getByTestId('steps')).toMatchTextContent(/200ms.*400ms.*800ms.*포기/);
  await click('하루에 한 번 죽음');
  await expect.element(page.getByTestId('steps')).not.toMatchTextContent(/포기/);
});

it('취소를 무시하는 일은 강제로 끝내지 않으면 계속 돌고, 강제로 끝내면 멈춘다', async () => {
  close = openBook(App, 'cancel');
  const verdict = page.getByTestId('verdict');
  await click('부탁만 하고 강제 종료 안 함');
  await click('일 시작');
  await click('취소');
  await expect.element(verdict).toMatchTextContent(/멈추지 않음/);
  await click('안 멈추면 1초 뒤 강제 종료');
  await click('일 시작');
  await expect.element(page.getByTestId('phase')).toMatchTextContent('파일 고치는 중');
  await click('취소');
  await expect.element(verdict).toMatchTextContent(/^멈춤/);
});

it('패키지 목록에서 고른 패키지의 기능을 실제로 돌려 본다', async () => {
  close = openBook(App, 'packages');
  await page.getByRole('table').getByRole('link', { name: 'execa' }).click();
  await click('켜 둔 채로 대화한다 실행');
  await expect.element(page.getByTestId('execa-talk')).toMatchTextContent(/통과.*2번 prompt: 한 번 더/);
  await expect.element(page.getByTestId('summary')).toMatchTextContent('6개 중 통과 1 · 실패 0');
});

it('사고를 실행하면 기대와 실제를 비교해 판정한다', async () => {
  close = openBook(App, 'incidents');
  await click('일하던 도중 버그로 죽는다 실행');
  const row = page.getByTestId('crash-pending');
  await expect.element(row).toMatchTextContent(/통과.*보고서\.pdf를 해석하다 실패했습니다/);
  await expect.element(page.getByTestId('summary')).toMatchTextContent('19개 중 통과 1 · 실패 0');
});

it('한 에이전트가 죽어도 나머지는 끝나고, 실패한 일은 다시 맡길 수 있다', async () => {
  close = openBook(App, 'team');
  await click('한 에이전트가 도중에 죽기');
  const counts = page.getByTestId('counts');
  await expect.element(counts, { timeout: 15_000 }).toMatchTextContent(/완료 4 · 실패 1/);
  await click('계약서 분석 다시');
  await expect.element(counts, { timeout: 15_000 }).toMatchTextContent(/완료 5 · 실패 1/);
});
