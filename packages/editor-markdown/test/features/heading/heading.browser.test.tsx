import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';
import { testExamples } from '../../specExamples';
import { spec } from './spec';

describe('명세의 예시', () => testExamples(spec));

const placeholder = (element: Element) => getComputedStyle(element, '::before').content;

test('빈 제목은 커서가 없어도 안내 글자를 보여 준다', async () => {
  const { container } = await openEditor('앞\n\n##\n\n### 글자\n');
  await expect.poll(() => placeholder(container.querySelector('h2')!)).toBe('"제목 2"');
  expect(placeholder(container.querySelector('h3')!)).toBe('none');
  expect(placeholder(container.querySelector('p')!)).toBe('none');
});

test('읽기 전용이면 안내 글자가 없다', async () => {
  const { container } = await openEditor('##\n', { editable: false });
  expect(placeholder(container.querySelector('h2')!)).toBe('none');
});

test('+ ⋮⋮는 가로로 놓이고, 빈 제목에서 +를 누르면 그 자리에서 메뉴가 열린다', async () => {
  const opened = await openEditor('##\n\n뒤\n');
  await userEvent.hover(opened.container.querySelector('h2')!);
  const add = page.getByRole('button', { name: '아래에 블록 추가' });
  await expect.element(add).toBeVisible();
  const [plus, grip] = [add, page.getByRole('button', { name: /끌어서/ })].map((button) => button.element().getBoundingClientRect());
  expect(plus.right).toBeLessThanOrEqual(grip.left);
  expect(plus.top).toBe(grip.top);
  await userEvent.click(add);
  await userEvent.click(page.getByRole('option', { name: '제목 3' }));
  await userEvent.keyboard('글자');
  await expect.poll(opened.markdown).toBe('### 글자\n\n뒤\n');
});
