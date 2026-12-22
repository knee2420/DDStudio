import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';
import { testExamples } from '../../specExamples';
import { spec } from './spec';

describe('명세의 예시', () => testExamples(spec));

const placeholder = (element: Element) => getComputedStyle(element, '::before').content;

test('빈 항목은 커서가 없어도 안내 글자를 보여 준다', async () => {
  const { container } = await openEditor('앞\n\n- 하나\n-\n');
  const [first, second] = container.querySelectorAll('li > p');
  await expect.poll(() => placeholder(second)).toBe('"목록"');
  expect(placeholder(first)).toBe('none');
});

test('글이 있는 항목에서 +를 누르면 아래에 새 항목이 생긴다', async () => {
  const opened = await openEditor('- 하나\n- 둘\n');
  await userEvent.hover(page.getByText('하나'));
  await userEvent.click(page.getByRole('button', { name: '아래에 블록 추가' }));
  await userEvent.click(page.getByRole('option', { name: '글머리 기호' }));
  await userEvent.keyboard('새 항목');
  await expect.poll(opened.markdown).toBe('- 하나\n- 새 항목\n- 둘\n');
});

test('되돌리기 한 번이면 Backspace 전으로 돌아간다', async () => {
  const opened = await openEditor('- 하나\n  - 가\n  - 끝\n');
  opened.select('끝');
  await userEvent.keyboard('{ArrowLeft}{Backspace}');
  await expect.poll(opened.markdown).toBe('- 하나\n  - 가\n\n  끝\n');
  await userEvent.keyboard('{Control>}z{/Control}');
  await expect.poll(opened.markdown).toBe('- 하나\n  - 가\n  - 끝\n');
});
