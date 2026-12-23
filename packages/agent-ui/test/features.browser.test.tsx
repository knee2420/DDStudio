import type { BookPage } from 'dev-book';
import { openBook } from 'dev-book/testing';
import { expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

// 스토리북에서 사람이 누르는 시험을 그대로 돌린다
const pages = import.meta.glob<BookPage>('../dev/pages/feature-*.page.tsx', { eager: true, import: 'default' });

for (const [path, { title }] of Object.entries(pages)) {
  it(`${title}: 스토리북 시험이 모두 통과한다`, async () => {
    onTestFinished(openBook(App, path.replace(/^.*\/|\.page\.tsx$/g, '')));
    await page.getByRole('button', { name: '빠르게' }).click();
    await page.getByRole('button', { name: '시험 모두 실행' }).click();
    const summary = page.getByTestId('summary');
    await expect.poll(() => {
      const [total, passed, failed] = summary.element().textContent!.match(/\d+/g)!.map(Number);
      return passed! + failed! === total;
    }, { timeout: 35_000 }).toBe(true);
    const failures = Array.from(document.querySelectorAll('.ad-table td')).filter((td) => td.querySelector('[role=alert]') || td.textContent!.includes('실패 ')).map((td) => td.textContent);
    expect(summary.element().textContent, failures.join('\n')).toMatch(/실패 0$/);
  });
}

const open = (id: string) => onTestFinished(openBook(App, id));
// 확인창이 뜨면 바깥은 역할로 찾을 수 없으므로 이름표와 글로 찾는다
const bar = page.getByTestId('now-bar');

// 「다음」을 누르는 것이 고른 글, 열린 창, 확인창을 건드리면 결과가 달라진다
for (const id of ['feature-selection-toolbar', 'feature-assistant-modal', 'feature-thread-list', 'feature-composer']) {
  it(`${id}: 한 단계씩 눌러도 모두 통과한다`, async () => {
    open(id);
    await page.getByRole('button', { name: '한 단계씩' }).click();
    await page.getByRole('button', { name: '시험 모두 실행' }).click();
    await expect.element(bar).toBeVisible();
    // 긴 답을 기다리는 동안에는 눌러도 아무 일이 없으므로 횟수가 아니라 시간으로 끊는다
    const deadline = Date.now() + 30_000;
    while (bar.query() && Date.now() < deadline) {
      // 마지막에는 누르려는 사이에 막대가 사라질 수 있다
      await bar.getByText('다음', { exact: true }).click({ timeout: 1000 }).catch((e: Error) => { if (bar.query()) throw e; });
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    await expect.element(page.getByTestId('summary')).toMatchTextContent(/^(\d+)개 중 통과 \1 · 실패 0$/);
  });
}

it('「다음」을 누르기 전에는 넘어가지 않고, 「그만」을 누르면 실패로 세지 않는다', async () => {
  open('feature-composer');
  await page.getByRole('button', { name: '한 단계씩' }).click();
  await page.getByRole('button', { name: '엔터로 보내고 입력칸을 비운다 실행' }).click();
  const now = page.getByTestId('now');
  await expect.element(now).toMatchTextContent(/쓰기/);
  const before = now.element().textContent;
  await new Promise((resolve) => setTimeout(resolve, 2000));
  expect(now.element().textContent).toBe(before);
  await bar.getByText('다음', { exact: true }).click();
  await expect.element(now).toMatchTextContent(/엔터 누르기/);
  await bar.getByText('그만', { exact: true }).click();
  await expect.element(bar).not.toBeInTheDocument();
  await expect.element(page.getByTestId('summary')).toMatchTextContent(/통과 0 · 실패 0/);
});
