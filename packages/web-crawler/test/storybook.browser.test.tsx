import { callApi } from 'dev-book';
import { openBook } from 'dev-book/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
const click = (name: string | RegExp) => page.getByRole('button', { name, exact: true }).click();
const status = page.getByTestId('status');
const slow = { timeout: 25_000 };
beforeEach(() => callApi('/api/crawler', 'reset', {}));
afterEach(() => close());

it('허락하면 신문의 기사를 모으고, 읽은 쪽을 본다', async () => {
  close = openBook(App, 'console');
  await click('신문 기사 모으기');
  await expect.element(page.getByRole('region', { name: '허락 물음' })).toBeVisible();
  await expect.element(status).toMatchTextContent('답을 기다림 · 읽음 0');
  await click('이번만 허락');
  await expect.element(status, slow).toMatchTextContent('끝남 · 읽음 12 · 못 읽음 2');
  await click('버스 요금, 이렇게 바뀐다 보기');
  await expect.poll(() => document.querySelector<HTMLIFrameElement>('.wc-viewer iframe')?.contentDocument?.body.textContent).toContain('버스 요금 예산은 3억 원이다.');
});

it('허락하지 않으면 아무것도 읽지 않는다', async () => {
  close = openBook(App, 'console');
  await click('설명서 한 폴더');
  await click('안 됨');
  await expect.element(status).toMatchTextContent('끝남 · 읽음 0 · 못 읽음 1');
});

it('로그인한 뒤 막혔던 보고서를 이어서 읽는다', async () => {
  close = openBook(App, 'console');
  await click('로그인이 필요한 보고서');
  await click('이번만 허락');
  await expect.element(page.getByRole('region', { name: '로그인 물음' }), slow).toBeVisible();
  await expect.element(page.getByRole('button', { name: '로그인했으니 이어서 읽기' })).toBeDisabled();
  // 사람이 창에 하는 일을 대신한다
  await callApi('/api/crawler', 'signIn', { autofill: true });
  await callApi('/api/crawler', 'answer', { allow: [(await callApi<{ run: { question: { sites: string[] } } }>('/api/crawler', 'view', {})).run.question.sites[0]!], always: false });
  await expect.element(status, slow).toMatchTextContent('끝남 · 읽음 4 · 못 읽음 0');
  await expect.element(page.getByText('내 계정', { exact: true }).first()).toBeVisible();
});

it('시나리오를 실행하면 기대와 실제를 비교해 판정한다', async () => {
  close = openBook(App, 'scenarios');
  await click('허락하기 전에는 요청을 하나도 보내지 않는다 실행');
  await expect.element(page.getByTestId('consent-first')).toMatchTextContent(/통과.*두 사이트에 간 요청이 없다/);
});

it('포털 검색·비교표를 구조화 모드로 읽고 구조화 탭을 확인한다', async () => {
  close = openBook(App, 'console');
  await click('포털 검색·비교표');
  await click('이번만 허락');
  await expect.element(status, slow).toMatchTextContent('끝남 · 읽음 1 · 못 읽음 0');
  await page.getByRole('button', { name: /보기$/ }).first().click();
  await page.getByRole('button', { name: /구조화/ }).click();
  await expect.element(page.getByTestId('structured-view')).toMatchTextContent(/알파 클라우드.*19,000원/s);
});

it('봇 차단 페이지에서 동승 전환을 허락하면 동승 브라우저로 이어서 읽는다', async () => {
  close = openBook(App, 'console');
  await click('차단 → 동승 전환');
  await click('이번만 허락');
  await expect.element(page.getByRole('region', { name: '동승 전환 물음' }), slow).toBeVisible();
  await click('동승 브라우저로 이어서 읽기');
  await expect.element(status, slow).toMatchTextContent('끝남 · 읽음 1 · 못 읽음 0');
  await expect.element(page.getByText('동승 브라우저', { exact: true }).first()).toBeVisible();
});

it('동승 브라우저 콘솔에서 민감 사이트 차단·스냅샷 마스킹·PNG 캡처를 확인한다', async () => {
  close = openBook(App, 'companion');
  await expect.element(page.getByTestId('companion-state'), slow).toMatchTextContent('연결됨');
  await expect.element(page.getByTestId('pairing-code')).toMatchTextContent(/^\d{6}$/);
  await click('민감 사이트 차단 시험 (ibk.co.kr)');
  await expect.element(page.getByTestId('companion-error'), slow).toMatchTextContent(/민감 사이트.*ibk\.co\.kr/);
  await click('상호작용 대시보드 (폼·비밀번호·XHR)');
  await expect.element(page.getByTestId('companion-snapshot'), slow).toMatchTextContent(/\[REDACTED\]/);
  await page.getByRole('button', { name: '캡처', exact: true }).first().click();
  await expect.element(page.getByTestId('companion-capture'), slow).toBeVisible();
});
