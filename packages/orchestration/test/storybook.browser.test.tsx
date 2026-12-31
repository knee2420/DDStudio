import { openBook } from 'dev-book/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
beforeEach(() => void (close = openBook(App, 'console')));
afterEach(() => close());
const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
const card = (name: string) => page.getByRole('region', { name, exact: true });
const run = page.getByTestId('run');

it('하나가 안 되면 일부만 된 것으로 남고, 안 된 것만 다시 하면 정리도 다시 한다', async () => {
  await click('나눠 조사하고 모으기');
  await expect.element(card('가격 조사')).toMatchTextContent(/빈 자리를 기다림/);
  await expect.element(run, { timeout: 10_000 }).toMatchTextContent('일부만 됨');
  await expect.element(card('정리')).toMatchTextContent(/모은 것: 국내 조사, 가격 조사/);
  await click('안 된 것만 다시');
  await expect.element(run, { timeout: 10_000 }).toMatchTextContent('모두 됨');
  await expect.element(card('정리')).toMatchTextContent(/모은 것: 국내 조사, 해외 조사, 가격 조사/);
});

it('같은 줄을 고치면 묻고, 새 모습에서 다시 하면 둘 다 남는다', async () => {
  await click('같은 문서 함께 고치기');
  await expect.element(card('제목 바꾸기'), { timeout: 10_000 }).toMatchTextContent(/겹침.*같은 줄을/);
  await expect.element(page.getByTestId('files')).toMatchTextContent(/제목 \(제목 다듬기\) 본문 맺음말 \(맺음말 다듬기\)/);
  await click('새 모습에서 다시');
  await expect.element(run, { timeout: 10_000 }).toMatchTextContent('모두 됨');
  await expect.element(page.getByTestId('files')).toMatchTextContent(/제목 \(제목 다듬기\) \(제목 바꾸기\)/);
});

it('폴더째 옮기는 일은 그 안을 고치는 일을 기다린다', async () => {
  await click('폴더 옮기기와 고치기');
  await expect.element(card('기획을 보관으로')).toMatchTextContent(/일정 고치기 끝나기를 기다림 \(고치는 곳이 겹침\)/);
  await expect.element(run, { timeout: 10_000 }).toMatchTextContent('모두 됨');
  await expect.element(page.getByTestId('files')).toMatchTextContent(/보관\/일정\.md 1월 \(일정 고치기\)/);
});

it('도중에 더한 일이 끝나야 정리한다. 하나만 그만두면 정리는 하지 못한다', async () => {
  await click('도중에 일 더하기');
  await click('첫째 장 그만두기');
  await expect.element(run, { timeout: 10_000 }).toMatchTextContent('일부만 됨');
  await expect.element(card('첫째 장')).toMatchTextContent(/그만둠/);
  await expect.element(card('둘째 장')).toMatchTextContent(/됨/);
  await expect.element(card('정리')).toMatchTextContent(/못 함.*앞의 일이 되지 않았습니다/);
});
