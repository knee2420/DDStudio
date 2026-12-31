import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());
const open = (id: string) => void (close = openBook(App, id));

const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const file = (name: string) => page.getByRole('complementary', { name: '바뀐 파일' }).getByRole('button', { name: new RegExp(name) }).first();
// 편집기 옆의 단추 묶음이거나, 원문의 줄에 붙은 카드다
const change = (name: string | RegExp) => page.getByRole('group', { name }).or(page.getByRole('region', { name }));
const tree = (name: string) => page.getByRole('treeitem', { name, exact: true });
const logged = (text: string) => expect.element(page.getByText(text, { exact: false }).first()).toBeInTheDocument();

it('문서 위에서 하나만 거절하면 그것만 파일에서 되돌아간다', async () => {
  open('review');
  await file('제품 요구사항').click();
  await expect.element(page.getByText('12월 10일 회의에서 정한', { exact: false })).toBeVisible();
  await change(/^추가: - 바뀐 곳마다/).getByRole('button', { name: '거절' }).click();
  await expect.element(page.getByRole('status').first()).toMatchTextContent('중 1개 정함');
  await change(/^수정: \| 기능/).getByRole('button', { name: '수락' }).click();
  await button('거절한 1개를 파일에서 되돌리기').click();
  await logged('파일 1개 되돌림: 기획/제품 요구사항.md');
  await expect.element(page.getByRole('status').first()).toMatchTextContent('변경 34개 중 1개 정함');
  await tree('제품 요구사항.md').dblClick();
  const now = page.getByLabelText('지금 내용');
  await expect.element(now).toMatchTextContent('| 복원 | 지니 |');
  await expect.element(now).not.toMatchTextContent('바뀐 곳마다 이유를 보고');
});

it('문단 안의 바뀐 낱말을 편집기 모양 위에 표시한다', async () => {
  open('review');
  await file('회의록').click();
  const words = (name: string) => [...document.querySelectorAll(`.dd-diff .dd-editor ${name}.dd-diff-word`)].map((word) => word.textContent);
  await expect.poll(() => words('del')).toContain('파일');
  expect(words('ins')).toContain('변경');
  expect(document.querySelectorAll('.dd-diff .dd-editor')).toHaveLength(2);
  await button('통합').click();
  await expect.poll(() => document.querySelectorAll('.dd-diff .dd-editor').length).toBe(1);
  await expect.poll(() => [words('del').includes('파일'), words('ins').includes('변경')]).toEqual([true, true]);
});

it('되돌리기만 있는 화면은 누른 곳만 바로 되돌리고, 옮긴 문서도 이력이 이어진다', async () => {
  open('document-versions');
  await button('버전 저장').click();
  await logged('버전 1 저장');
  const text = page.getByLabelText('지금 글');
  await text.fill('# 회의록\n\n되돌리기는 변경마다 한다.\n\n다음 회의는 12월 17일이다.\n');
  await button('문서 옮기기').click();
  await button('지금과 비교').click();
  await expect.element(page.getByText('변경 2개').first()).toBeVisible();
  await expect.element(button('수락')).not.toBeInTheDocument();
  await change(/^수정: 다음 회의/).getByRole('button', { name: '되돌리기' }).click();
  await expect.element(text).toHaveValue('# 회의록\n\n되돌리기는 변경마다 한다.\n\n다음 회의는 12월 10일이다.\n');
});

it('키보드로 다음 변경에 가서 정하고 무른다', async () => {
  open('review');
  await file('설정.json').click();
  await userEvent.keyboard('j');
  await expect.poll(() => document.querySelector('.dd-vc-change[data-current]')?.getAttribute('aria-label')).toContain('editor.fontSize');
  await userEvent.keyboard('r');
  await expect.element(page.getByRole('status').first()).toMatchTextContent('중 1개 정함');
  await button(/^되돌릴 것 1$/).click();
  await expect.poll(() => document.querySelectorAll('.dd-vc-files li').length).toBe(1);
  await userEvent.keyboard('u');
  await expect.element(page.getByRole('status').first()).toMatchTextContent('중 0개 정함');
  // 파일의 마지막 변경 다음은 다음 파일이다
  await button(/^전체/).click();
  for (let i = 0; i < 6; i += 1) await userEvent.keyboard('j');
  await expect.element(page.getByRole('main', { name: '개발/설정.json' })).not.toBeInTheDocument();
});

it('모두 거절하면 옮기고 지운 파일까지 원래대로 돌아온다', async () => {
  open('review');
  await expect.element(tree('2026-12 회의록.md')).toBeInTheDocument();
  await button('모두 거절').click();
  await button(/개를 파일에서 되돌리기$/).click();
  await expect.element(page.getByText('바뀐 것이 없습니다')).toBeVisible();
  await expect.element(tree('회의록.md')).toBeInTheDocument();
  await expect.element(tree('옛 계획.md')).toBeInTheDocument();
  await expect.element(tree('출시 점검표.md')).not.toBeInTheDocument();
});

it('그사이 같은 줄이 바뀌면 묻고, 다른 줄이면 저절로 합친다', async () => {
  open('review');
  await button('같은 줄을 밖에서 고치기').click();
  await button('다른 줄을 밖에서 고치기').click();
  await logged('밖에서 고침: 개발/구조.md');
  await file('제품 요구사항').click();
  await change(/^수정: \| 기능/).getByRole('button', { name: '거절' }).click();
  await file('구조.md').click();
  await button('이 파일 모두 거절').click();
  await button('거절한 2개를 파일에서 되돌리기').click();
  await logged('그사이 고친 내용과 합침: 개발/구조.md');
  await expect.element(button('정한 대로 적용')).toBeDisabled();
  await button('지금 파일 쓰기').click();
  await button('정한 대로 적용').click();
  await logged('파일 2개 되돌림');
  await tree('제품 요구사항.md').dblClick();
  await expect.element(page.getByLabelText('지금 내용')).toMatchTextContent('| 검토 화면 | 바다 | 변경마다');
  await tree('구조.md').dblClick();
  await expect.element(page.getByLabelText('지금 내용')).toMatchTextContent('서로를 가져다 쓰지 않는다');
  await expect.element(page.getByLabelText('지금 내용')).not.toMatchTextContent('검토 화면도 탭');
});
