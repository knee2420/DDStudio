import { callApi } from 'dev-book';
import { openBook } from 'dev-book/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';
import type { TeamView } from '../dev/consoleTypes';

const API = '/api/tasks';
const slow = { timeout: 25_000 };
let close = () => {};
const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click();
beforeEach(() => callApi(API, 'teamReset', {}));
afterEach(() => close());

it('메인 둘이 보조 여섯과 함께 웹을 읽고, 허락과 로그인은 사용자가 답한다', async () => {
  close = openBook(App, 'team');
  await click('메인 둘이 웹 조사');
  const asked = page.getByRole('region', { name: /물음$/ });
  await expect.element(asked.first(), slow).toBeVisible();
  // 물음이 뜨는 대로 사용자가 답한다
  await expect.poll(async () => {
    const { questions, jobs } = await callApi<TeamView>(API, 'team', {});
    for (const { itemId, detail } of questions) {
      if (detail.kind === 'login') await callApi(API, 'teamSignIn', { itemId, autofill: true });
      await callApi(API, 'teamAnswer', { itemId, answer: { allow: detail.sites, always: false } });
    }
    return jobs.find(({ title }) => title === '메인 둘이 웹 조사')?.counts.done;
  }, slow).toBe(2);
  await expect.element(page.getByTestId('together')).toMatchTextContent(/가장 많을 때 [4-8]/);
  await click('회원 조사 결과 보기');
  await expect.element(page.getByRole('region', { name: '에이전트의 답' })).toMatchTextContent(/부른 도구: delegate.*57억 원/);
});

it('모으던 도중 앱이 꺼져도 이어서 끝내고, 읽은 쪽을 원문으로 본다', async () => {
  close = openBook(App, 'team');
  await click('에이전트 없이 모으기');
  await click('이번만 허락');
  await expect.element(page.getByRole('button', { name: /articles\/12 결과 보기/ }), slow).toBeVisible();
  await click('앱이 갑자기 꺼짐');
  await expect.element(page.getByRole('region', { name: '신문 모으기', exact: true }).getByTestId('counts').first(), slow).toMatchTextContent('일부만 됨 1');
  await click('/articles/1 결과 보기');
  await expect.poll(() => document.querySelector<HTMLIFrameElement>('.bt-viewer iframe')?.contentDocument?.body.textContent).toContain('버스 요금 예산은 3억 원이다.');
});
