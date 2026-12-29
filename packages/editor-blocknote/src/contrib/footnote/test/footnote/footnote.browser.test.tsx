import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('/각주: 비어 있는 번호를 넣고 문서 끝 설명 칸으로 스크롤해 간다', async () => {
  const filler = Array.from({ length: 30 }, (_, index) => `줄 ${index + 1}`).join('\n\n');
  const opened = await openEditor(`본문\n\n${filler}\n\n[^1]: 첫 각주\n`);
  opened.container.style.height = '240px';
  opened.container.style.overflow = 'auto';
  opened.container.scrollTop = 0;

  opened.cursorAfter('본문');
  await userEvent.keyboard(' /각주{Enter}');

  const second = opened.container.querySelector<HTMLElement>('.dd-footnote[data-footnote-text="2"]')!;
  await expect.poll(() => second.querySelector('.dd-footnote-content')?.getAttribute('data-placeholder')).toBe('각주 내용을 적으세요');
  await expect.poll(() => opened.container.scrollTop).toBeGreaterThan(0);

  await userEvent.keyboard('새 각주');
  await expect.poll(opened.markdown).toBe(`본문 [^2]\n\n${filler}\n\n[^1]: 첫 각주\n\n[^2]: 새 각주\n`);
});

test('본문 각주 번호를 누르면 해당 설명 칸으로 이동한다', async () => {
  const filler = Array.from({ length: 30 }, (_, index) => `줄 ${index + 1}`).join('\n\n');
  const opened = await openEditor(`본문[^1]\n\n${filler}\n\n[^1]: 첫 각주\n`);
  opened.container.style.height = '240px';
  opened.container.style.overflow = 'auto';
  opened.container.scrollTop = 0;

  await userEvent.click(page.getByText('1', { exact: true }));
  await expect.poll(() => opened.container.scrollTop).toBeGreaterThan(0);
  await expect.poll(() => opened.editor.getTextCursorPosition().block.type).toBe('footnote');
});
