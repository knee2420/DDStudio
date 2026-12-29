import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from './openEditor';

test('제목 1~6 모두 사이드 핸들(+ ⋮⋮)이 첫 줄 텍스트 중앙에 맞는다', async () => {
  const headings = ['제목 1', '제목 2', '제목 3', '제목 4', '제목 5', '제목 6'];
  const longHeading4 = '매우 긴 제목 4 첫째 줄과 둘째 줄이 나뉠 때도 핸들은 첫째 줄에 맞춰야 한다';
  const opened = await openEditor(`${headings.map((label, index) => `${'#'.repeat(index + 1)} ${label}`).join('\n\n')}\n\n#### ${longHeading4}\n\n본문\n`);
  opened.container.style.width = '360px';

  for (const label of headings) {
    const inline = page.getByText(label, { exact: true }).element();
    await userEvent.hover(inline);
    const handle = page.getByRole('button', { name: '블록 메뉴 열기' });
    await expect.element(handle).toBeVisible();
    await expect
      .poll(() => {
        const inlineRect = inline.getBoundingClientRect();
        const menuRect = handle.element().closest('.bn-side-menu')!.getBoundingClientRect();
        return Math.abs(menuRect.top + menuRect.height / 2 - (inlineRect.top + inlineRect.height / 2));
      })
      .toBeLessThan(2);
  }

  // 여러 줄로 감긴 제목 4도 전체 높이가 아니라 첫 줄 중앙에 맞춰야 한다
  const wrapped = page.getByText(longHeading4, { exact: true }).element();
  const firstLineHeight = Number.parseFloat(getComputedStyle(wrapped).lineHeight);
  expect(wrapped.getBoundingClientRect().height).toBeGreaterThan(firstLineHeight * 1.5);
  await userEvent.hover(wrapped);
  const handle = page.getByRole('button', { name: '블록 메뉴 열기' });
  await expect.element(handle).toBeVisible();
  await expect
    .poll(() => {
      const inlineRect = wrapped.getBoundingClientRect();
      const menuRect = handle.element().closest('.bn-side-menu')!.getBoundingClientRect();
      return Math.abs(menuRect.top + menuRect.height / 2 - (inlineRect.top + firstLineHeight / 2));
    })
    .toBeLessThan(2);
});
