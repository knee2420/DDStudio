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
