import '../dev/styles.css';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';
import { sandbox } from '../dev/sandboxClient';

let root: Root;
beforeEach(async () => {
  await sandbox.reset();
  window.location.hash = '#/conversations';
  const host = document.createElement('div');
  host.style.height = '850px';
  document.body.replaceChildren(host);
  root = createRoot(host);
  root.render(<App />);
});
afterEach(() => root.unmount());

const row = (name: string) => page.getByRole('treeitem', { name, exact: true });
const button = (name: string) => page.getByRole('button', { name, exact: true });
const content = page.getByRole('region', { name: '대화 내용' });

it('비어 있던 목록이 채워지고, 다시 켜도 펼침과 바꾼 제목이 남는다', async () => {
  await expect.element(page.getByText('저장된 대화가 없습니다')).toBeVisible();
  await button('샘플 대화 넣기').click();
  await row('출시 일정').click();
  await row('출시가 언제죠?').click();
  await expect.element(content).toMatchTextContent(/2027년 2월 3일/);

  await row('문서 정리').click();
  await userEvent.keyboard('{F2}');
  await page.getByLabelText('새 이름').fill('회의 정리');
  await userEvent.keyboard('{Enter}');
  await expect.element(row('회의 정리')).toBeVisible();

  await button('앱 다시 켜기').click();
  await expect.element(content).toMatchTextContent(/대화를 고르세요/);
  await expect.element(row('출시가 언제죠?')).toBeVisible();
  await expect.element(row('회의 정리')).toHaveAttribute('aria-expanded', 'true');
  await button('대화 찾기').click();
  await expect.element(page.getByText('최근', { exact: true })).toBeVisible();
  await expect.element(page.getByRole('option').first()).toMatchTextContent(/출시 일정/);
});

it('메시지를 검색해 열고, 대화를 지우면 검색에서도 빠진다', async () => {
  await button('샘플 대화 넣기').click();
  await button('메시지 검색').click();
  const input = page.getByRole('textbox', { name: '검색' });
  await input.fill('점검표');
  await page.getByRole('treeitem', { name: /^2: / }).click();
  await expect.element(content.getByText(/점검표를 만들기로/)).toHaveAttribute('aria-current', 'true');

  await button('대화 목록').click();
  await row('문서 정리').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '대화 지우기' }).click();
  await expect.element(row('문서 정리')).not.toBeInTheDocument();
  await button('메시지 검색').click();
  await input.fill('점검표');
  await expect.element(page.getByText('찾은 내용이 없습니다')).toBeVisible();
});
