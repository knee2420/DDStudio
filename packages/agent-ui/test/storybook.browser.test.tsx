import { openBook } from 'dev-book/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let close: () => void;
beforeEach(() => void (close = openBook(App, 'chat-playground')));
afterEach(() => close());

const thread = page.getByRole('region', { name: '대화' });
const tasks = page.getByRole('region', { name: '작업 현황' });
const type = async (text: string) => {
  await page.getByLabelText('메시지 입력').fill(text);
  await userEvent.keyboard('{Enter}');
};

it('엔터로 보내고 답변을 받는다', async () => {
  await type('질문입니다');
  await expect.element(thread).toMatchTextContent(/"질문입니다"에 대한 답변입니다/);
  await expect.element(page.getByLabelText('메시지 입력')).toHaveValue('');
  await expect.element(page.getByRole('button', { name: '보내기', exact: true })).toBeVisible();
});

it('허용하면 도구가 끝나고, 거절하면 실패로 남는다', async () => {
  await type('기획서 수정');
  await page.getByRole('button', { name: '한 번 허용' }).click();
  await expect.element(thread).toMatchTextContent(/제목을 바꿨습니다/);
  await expect.element(tasks).toMatchTextContent(/완료/);

  await type('다시 수정');
  await page.getByRole('button', { name: '거절' }).click();
  await expect.element(thread).toMatchTextContent(/그대로 두었습니다/);
  await expect.element(tasks).toMatchTextContent(/실패/);
  await expect.element(page.getByRole('alertdialog')).not.toBeInTheDocument();
});

it('답변을 멈추고 이어서 새로 보낼 수 있다', async () => {
  await type('길게');
  await page.getByRole('button', { name: '멈추기' }).click();
  await expect.element(thread).toMatchTextContent(/멈췄습니다/);
  await type('다음 질문');
  await expect.element(thread).toMatchTextContent(/"다음 질문"에 대한 답변입니다/);
});

it('실패를 알리고 영어로도 보인다', async () => {
  await type('오류');
  await expect.element(page.getByRole('alert')).toMatchTextContent(/모델에 연결하지 못했습니다/);
  await page.getByRole('button', { name: '언어: ko' }).click();
  await expect.element(page.getByRole('alert')).toMatchTextContent(/Could not finish/);
});
