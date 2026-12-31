import { openBook, runChecks } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());
const open = (id: string) => void (close = openBook(App, id));

const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const file = (name: string) => page.getByRole('complementary', { name: '바뀐 파일' }).getByRole('button', { name: new RegExp(name) }).first();
const change = (name: string | RegExp) => page.getByRole('group', { name }).or(page.getByRole('region', { name }));
const tree = (name: string) => page.getByRole('treeitem', { name, exact: true });
const logged = (text: string) => expect.element(page.getByText(text, { exact: false }).first()).toBeInTheDocument();

it('충돌마다 골라 합치고, 깨진 JSON은 저장하지 못하게 한다', async () => {
  open('conflict');
  const result = page.getByLabelText('저장할 내용');
  await expect.element(result).toMatchTextContent('아직 정하지 않은 충돌');
  await button('에이전트 글 쓰기').click();
  await expect.element(result).toMatchTextContent('2월 첫 주다');
  await expect.element(result).toMatchTextContent('지니가 맡는다');

  await button('합치면 깨지는 JSON').click();
  await button('둘 다').first().click();
  await expect.element(page.getByRole('alert')).toMatchTextContent('올바른 JSON이 아닙니다');
  await expect.element(result).toMatchTextContent('아직 정하지 않은 충돌');
  await button('직접 쓰기').click();
  await page.getByRole('textbox', { name: '직접 쓰기' }).fill('  "크기": 15,\n  "줄 간격": 1.7,\n  "맞춤법": true');
  await expect.element(result).toMatchTextContent('"맞춤법": true');
});

it('앱을 다시 켜도 체크포인트가 남아 비교하고 복원한다', async () => {
  open('history');
  await button('모두 비우기').click();
  await expect.element(page.getByText('아직 체크포인트가 없습니다')).toBeVisible();
  await button('에이전트 작업 한 번').click();
  await expect.element(page.getByText('회의 결정 반영', { exact: true })).toBeVisible();
  await button('파일 하나 지우기').click();
  await expect.element(tree('옛 계획.md')).not.toBeInTheDocument();
  await button('앱 다시 켜기').click();
  await expect.element(page.getByText('회의 결정 반영', { exact: true })).toBeVisible();

  await button('지금과 비교').last().click();
  await expect.element(file('옛 계획')).toBeVisible();
  await file('회의록').click();
  await logged('회의에서 정한 내용을 옮김');

  await button('이 시점으로 복원').last().click();
  await expect.element(tree('옛 계획.md')).toBeInTheDocument();
  await logged('시점으로 복원');
});

it('직접 고치면 바로 다시 견주고, 거절한 최종 내용을 보여 준다', async () => {
  open('playground');
  await button('문단 순서').click();
  await expect.element(page.getByRole('status').first()).toMatchTextContent('변경 1개');
  await button('줄바꿈 방식만').click();
  await expect.element(page.getByText('LF → CRLF')).toBeVisible();
  await button('공백만 바뀜').click();
  await expect.element(page.getByRole('status').first()).toMatchTextContent('변경 2개');
  await button('공백 무시').click();
  await expect.element(page.getByRole('status').first()).toMatchTextContent('변경 1개');
  await button('거절').click();
  await expect.element(page.getByLabelText('최종 내용')).toMatchTextContent('const b = 2;');
  await page.getByLabelText('후', { exact: true }).fill('if (a) {\nreturn 1;\n}\nconst b = 2;\n');
  await expect.element(page.getByText('바뀐 것이 없습니다')).toBeVisible();
});

it('파일 251개와 긴 문서도 원래 편집기 두 개로 견주고, 멀리 있는 변경으로 간다', async () => {
  open('large');
  await expect.element(page.getByRole('status').first()).toMatchTextContent('변경 400개');
  await expect.poll(() => document.querySelectorAll('.dd-diff [data-change]').length, { timeout: 30_000 }).toBeGreaterThan(200);
  expect(document.querySelectorAll('.dd-editor')).toHaveLength(2);
  await button('이전 변경').click();
  await button('다음 변경').click();
  for (let i = 0; i < 5; i += 1) await button('다음 변경').click();
  const content = document.querySelector('.dd-vc-content')!;
  await expect.poll(() => {
    const [box, view] = [document.querySelector('.dd-diff [data-current]')?.getBoundingClientRect(), content.getBoundingClientRect()];
    return box !== undefined && box.top >= view.top && box.bottom <= view.bottom;
  }).toBe(true);
});

it('형식 Registry의 시험이 모두 통과하고, CSV에서 행과 열을 따로 거절한다', async () => {
  open('formats');
  await button('시험 모두 실행').click();
  await expect.element(page.getByTestId('summary')).toMatchTextContent('11개 중 통과 11 · 실패 0');

  const result = page.getByLabelText('최종 내용');
  await change(/^추가: 노을/).getByRole('button', { name: '거절' }).click();
  await expect.element(result).not.toMatchTextContent('노을');
  await change(/^추가: 비고/).getByRole('button', { name: '거절' }).click();
  await expect.element(result).not.toMatchTextContent('휴가');
  await expect.element(result).toMatchTextContent('하늘,기획,12');
});

it('앱이 더한 형식은 화면을 넣지 않아도 정할 수 있고, 넣으면 그 화면으로 보인다', async () => {
  open('formats');
  await button('.env (앱이 더함)').click();
  await expect.element(page.getByTestId('handler')).toMatchTextContent('.env');
  await change('추가: 언어').getByRole('button', { name: '거절' }).click();
  await expect.element(page.getByLabelText('최종 내용')).not.toMatchTextContent('언어');
  await button('비교만 넣음').click();
  await change('수정: 포트').getByRole('button', { name: '거절' }).click();
  await expect.element(page.getByLabelText('최종 내용')).toMatchTextContent('포트=3000');
  await button('넣지 않음').click();
  await expect.element(page.getByTestId('handler')).toMatchTextContent('글');
});

it('트리의 변경 표시: 스토리북 시험이 모두 통과한다', async () => {
  const { summary, failures } = await runChecks(App, 'feature-tree-marks');
  expect(failures).toEqual([]);
  expect(summary).toMatch(/실패 0$/);
});
