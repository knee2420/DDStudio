import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());
const open = (id: string) => void (close = openBook(App, id));

const row = (name: string) => page.getByRole('treeitem', { name, exact: true });
const button = (name: string) => page.getByRole('button', { name, exact: true });
const log = (text: string) => expect.element(page.getByText(text, { exact: false }).first()).toBeInTheDocument();

it('펼치고, 고르고, 키보드로 옮겨 다닌다', async () => {
  open('tree-scenarios');
  await row('기획').click();
  await expect.element(row('요구사항.md')).toBeVisible();
  await userEvent.keyboard('{ArrowDown}');
  await expect.element(row('요구사항.md')).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await log('열기: 요구사항.md');
  await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
  await expect.element(row('요구사항.md')).not.toBeInTheDocument();
});

it('빈 폴더도 폴더로 보인다', async () => {
  open('tree-scenarios');
  await expect.element(row('빈 폴더')).toHaveAttribute('aria-expanded', 'false');
  await expect.element(row('README.md')).not.toHaveAttribute('aria-expanded');
});

it('F2로 이름을 바꾸고 Esc로 그만둔다', async () => {
  open('tree-scenarios');
  await row('README.md').click();
  await userEvent.keyboard('{F2}');
  const input = page.getByLabelText('새 이름');
  await expect.element(input).toHaveFocus();
  await input.fill('소개.md');
  await userEvent.keyboard('{Escape}');
  await expect.element(row('README.md')).toHaveFocus();

  await userEvent.keyboard('{F2}');
  await expect.element(input).toHaveFocus();
  await input.fill('');
  await expect.element(page.getByRole('alert')).toMatchTextContent(/이름을 입력하세요/);
  await input.fill('소개.md');
  await userEvent.keyboard('{Enter}');
  await expect.element(row('소개.md')).toBeVisible();
  await expect.element(row('README.md')).not.toBeInTheDocument();
});

it('이름 바꾸기가 실패하면 원래 이름과 이유를 보인다', async () => {
  open('tree-scenarios');
  await button('다음 요청 실패').click();
  await row('README.md').click();
  await userEvent.keyboard('{F2}');
  await page.getByLabelText('새 이름').fill('소개.md');
  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByRole('alert')).toMatchTextContent(/연결이 끊겼습니다/);
  await expect.element(row('README.md')).toBeVisible();
});

it('폴더 읽기가 실패하면 그 줄에서 다시 시도한다', async () => {
  open('tree-scenarios');
  await button('다음 요청 실패').click();
  await row('기획').click();
  await expect.element(row('기획')).toMatchTextContent(/읽지 못했습니다/);
  await button('다시 시도').click();
  await expect.element(row('요구사항.md')).toBeVisible();
});

it('끌어서 폴더로 옮긴다', async () => {
  open('tree-scenarios');
  await row('README.md').dropTo(row('빈 폴더'));
  await expect.element(row('README.md')).not.toBeInTheDocument();
  await row('빈 폴더').click();
  await expect.element(row('README.md')).toHaveAttribute('aria-level', '2');
});

it('여러 개를 골라 우클릭하면 모두에게 적용되고, 빈 곳은 따로 열린다', async () => {
  open('tree-scenarios');
  await row('README.md').click();
  await row('빈 폴더').click({ modifiers: ['ControlOrMeta'] });
  await row('빈 폴더').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '지우기 (2개)' }).click();
  await expect.element(row('README.md')).not.toBeInTheDocument();
  await expect.element(row('빈 폴더')).not.toBeInTheDocument();

  await page.getByRole('tree').click({ button: 'right', position: { x: 200, y: 300 } });
  await page.getByRole('menuitem', { name: '새 문서' }).click();
  await expect.element(row('빈 곳에서 만든 문서.md')).toBeVisible();
});

it('메뉴에서 이름 바꾸기를 시작하면 입력에 초점이 간다', async () => {
  open('tree-scenarios');
  await row('README.md').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /이름 바꾸기/ }).click();
  await expect.element(page.getByLabelText('새 이름')).toHaveFocus();
});

it('바깥에서 늘어도 펼침이 남고, 깊은 항목을 찾아간다', async () => {
  open('tree-scenarios');
  await row('개발').click();
  await button('바깥에서 추가').click();
  await expect.element(row('새 문서 1.md')).toBeVisible();
  await expect.element(row('구조.md')).toBeVisible();
  await button('깊은 항목 찾아가기').click();
  await expect.element(row('설정.md')).toHaveAttribute('aria-selected', 'true');
});

it('20,000개에서도 보이는 만큼만 그리고 먼 항목으로 간다', async () => {
  open('large-tree');
  await expect.element(row('문서 1')).toBeVisible();
  await button('15,000번째로').click();
  await expect.element(row('문서 15000')).toBeVisible();
  expect(document.querySelectorAll('[role=treeitem]').length).toBeLessThan(80);
  await row('문서 15000').click();
  await userEvent.keyboard('{End}');
  await expect.element(row('문서 20000')).toHaveFocus();
  await userEvent.keyboard('{F2}');
  await expect.element(page.getByLabelText('새 이름')).not.toBeInTheDocument();
});

it('팔레트: 앞 글자로 명령을 고르고 최근 항목이 위로 온다', async () => {
  open('palette');
  await button('명령 실행').click();
  const input = page.getByRole('combobox', { name: '명령 팔레트' });
  await expect.element(input).toHaveFocus();
  await input.fill('>다크');
  await expect.element(page.getByRole('option')).toMatchTextContent(/테마 바꾸기/);
  await userEvent.keyboard('{Enter}');
  await log('명령 실행: 테마 바꾸기');
  await expect.element(input).not.toBeInTheDocument();

  await button('명령 실행').click();
  await expect.element(page.getByText('최근', { exact: true })).toBeVisible();
  await expect.element(page.getByRole('option').first()).toMatchTextContent(/테마 바꾸기/);
});

it('팔레트: 늦게 온 옛 답은 버리고, 실행 실패를 알린다', async () => {
  open('palette');
  await button('문서 찾기').click();
  const input = page.getByRole('combobox', { name: '명령 팔레트' });
  await input.fill('일');
  await input.fill('설정');
  await expect.element(page.getByRole('option')).toMatchTextContent(/설정/);
  await new Promise((resolve) => setTimeout(resolve, 800));
  await expect.element(page.getByRole('option')).toMatchTextContent(/설정/);
  await input.fill('>실패');
  await expect.element(page.getByRole('option')).toMatchTextContent(/실패하는 명령/);
  await userEvent.keyboard('{Enter}');
  await log('실행 실패: 권한이 없습니다');
});

it('검색: 문서별로 묶어 강조하고, 줄을 누르면 알린다', async () => {
  open('search');
  const input = page.getByRole('textbox', { name: '검색' });
  await input.fill('release');
  await expect.element(page.getByRole('status').first()).toMatchTextContent(/문서 1개에서 2줄/);
  await page.getByRole('button', { name: '대소문자 구분' }).click();
  await expect.element(page.getByText('문서 1개에서 1줄')).toBeVisible();
  await page.getByRole('treeitem', { name: /^2: / }).click();
  await log('release.md 2번째 줄');
  await input.fill('오류');
  await expect.element(page.getByRole('alert')).toMatchTextContent(/색인을 열 수 없습니다/);
  await input.fill('없는 말');
  await expect.element(page.getByText('찾은 내용이 없습니다')).toBeVisible();
  await input.fill('많이');
  await expect.element(page.getByText(/일부만 보입니다/)).toBeVisible();
  expect(document.querySelectorAll('[role=treeitem]').length).toBeLessThan(80);
});
