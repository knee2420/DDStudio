import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let close: () => void;
afterEach(() => close());

const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
const tab = (name: string) => page.getByRole('tab', { name, exact: true });
const pageNumber = page.getByLabelText('쪽 번호');
const cards = () => [...document.querySelectorAll('.renderer-mark')].map((card) => card.textContent);

it('인용 번호를 누르면 원문의 그 자리로 가고, 틀린 인용은 원문으로 고칠 수 있다', async () => {
  close = openBook(App, 'report');
  await expect.element(page.getByText('원문에 없는 인용')).toBeVisible();
  await expect.element(button('인용 3')).toBeDisabled();
  await button('원문으로 고치기').click();
  await expect.element(button('인용 3')).toBeEnabled();
  await expect.element(page.getByText('원문에 없는 인용')).not.toBeInTheDocument();

  await button('인용 4').click();
  await expect.element(pageNumber).toHaveValue('2');
  const active = () => [...document.querySelectorAll('.renderer-marker[data-active]')].map((one) => one.querySelector('button')!.getAttribute('aria-label'));
  await expect.poll(active).toContain('근거 4');
  expect(new Set(active())).toEqual(new Set(['근거 4']));
  await button('3쪽에 이어짐').click();
  await expect.element(pageNumber).toHaveValue('3');
});

it('원문의 글을 골라 인용하면 보고서에 들어간다', async () => {
  close = openBook(App, 'report');
  await expect.element(button('인용 2')).toBeEnabled();
  const marker = document.querySelector('.renderer-marker:has([aria-label="근거 2"])')!.getBoundingClientRect();
  const stage = document.querySelector('.renderer-stage')!.getBoundingClientRect();
  // 근거 2의 바로 아랫줄을 두 번 누른다
  await userEvent.dblClick(document.querySelector('.renderer-stage')!, { position: { x: marker.x - stage.x + 40, y: marker.y - stage.y + marker.height * 2 } });
  await button('인용').click();
  await expect.element(button('인용 5')).toBeEnabled();
});

it('에이전트의 표시를 수락·거절하고 되돌린다', async () => {
  close = openBook(App, 'agent-review');
  await expect.element(button('에이전트에게 읽고 표시하게 하기')).toBeEnabled();
  await button('에이전트에게 읽고 표시하게 하기').click();
  await expect.element(page.getByText(/찾지 못했습니다[^]*31%/)).toBeVisible();
  await button('옆 패널').click();
  await tab('표시').click();
  await expect.poll(() => cards().length).toBe(4);

  await page.getByRole('button', { name: '수락' }).first().click();
  await expect.poll(() => cards()[0]).toContain('수락함');
  await page.getByRole('button', { name: '거절' }).first().click();
  await expect.poll(() => cards().length).toBe(3);
  await button('실행 취소').click();
  await expect.poll(() => cards().length).toBe(4);

  await page.getByRole('button', { name: /가장 큰 위험/ }).click();
  await expect.element(pageNumber).toHaveValue('4');
  await page.getByLabelText('답글').fill('확인했습니다');
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => cards().find((text) => text.includes('가장 큰 위험'))).toContain('나 확인했습니다');
});

it('양식을 채우고, 영구히 가리기 전에 허락을 받는다', async () => {
  close = openBook(App, 'form');
  await expect.element(button('에이전트에게 양식 채우게 하기')).toBeEnabled();
  await button('에이전트에게 양식 채우게 하기').click();
  await expect.element(page.getByText(/'바닐라 맛'은\(는\) 고를 수 없습니다/)).toBeVisible();
  await expect.element(button('개인정보 가리게 하기')).toBeEnabled();

  await button('개인정보 가리게 하기').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '거절' }).click();
  await expect.poll(() => document.querySelector('[data-failed="true"]')?.textContent).toContain('applyRedactions');
  // 거절하면 후보가 그대로 남는다. 다시 부탁해 허락하면 글이 사라진다
  await expect.element(button('개인정보 가리게 하기')).toBeEnabled();
  await button('개인정보 가리게 하기').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '허락' }).click();
  await expect.element(page.getByText('{ "matches": [], "more": false }')).toBeVisible();
  await expect.element(button('실행 취소')).toBeDisabled();
});

it('명령 실험실의 모든 명령이 예시 값으로 돈다', async () => {
  close = openBook(App, 'commands');
  await expect.element(button('info 실행')).toBeEnabled();
  const ran = async (name: string, expected: '성공' | '실패' = '성공') => {
    await button(name).click();
    await expect.poll(() => document.querySelector('textarea')!.value).not.toContain('(표시 id)');
    await button(`${name} 실행`).click();
    // 기록에 이 명령이 남으면 끝난 것이다
    if (expected === '성공') await expect.element(page.getByText(new RegExp(`${name}: \\d+ms`)).first()).toBeVisible();
    await expect.element(page.getByText(expected, { exact: true })).toBeVisible();
  };
  for (const name of ['info', 'readText', 'readPieces', 'outline', 'pageImage', 'search', 'locate', 'checkEvidence']) await ran(name);
  for (const name of ['addMarks', 'listMarks', 'updateMark', 'replyMark', 'reviewMark', 'exportMarks', 'removeMarks', 'importMarks']) await ran(name);
  for (const name of ['rotatePages', 'movePages', 'insertBlankPage', 'insertPdf', 'deletePages', 'extractPages', 'undo', 'redo', 'save']) await ran(name);
  await ran('applyRedactions', '실패');
  await button('신청서로 바꾸기').click();
  await expect.element(page.getByText('/ 3', { exact: false })).toBeVisible();
  for (const name of ['listFields', 'fillFields']) await ran(name);
});
