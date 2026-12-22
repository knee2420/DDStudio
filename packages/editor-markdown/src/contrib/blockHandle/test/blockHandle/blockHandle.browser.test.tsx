import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('끌어서 옮긴다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n\n셋째\n');
  await userEvent.hover(page.getByText('셋째'));
  await userEvent.dragAndDrop(page.getByRole('button', { name: /끌어서/ }), page.getByText('첫째'), { targetPosition: { x: 5, y: 2 } });
  await expect.poll(opened.markdown).toBe('셋째\n\n첫째\n\n둘째\n');
});

test('목록의 항목 하나를 지운다', async () => {
  const opened = await openEditor('- 하나\n- 둘\n- 셋\n');
  await userEvent.hover(page.getByText('둘'));
  await userEvent.click(page.getByRole('button', { name: /끌어서/ }));
  await userEvent.click(page.getByRole('option', { name: '삭제' }));
  await expect.poll(opened.markdown).toBe('- 하나\n- 셋\n');
});

test('읽기 전용이면 뜨지 않는다', async () => {
  await openEditor('첫째\n', { editable: false });
  await userEvent.hover(page.getByText('첫째'));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(page.getByRole('button', { name: /끌어서/ }).elements()).toHaveLength(0);
});

test('메뉴를 연 채 스크롤하면 손잡이가 블록을 따라간다', async () => {
  const opened = await openEditor(`글자\n\n${'긴 글\n\n'.repeat(60)}`);
  await userEvent.hover(page.getByText('글자'));
  await userEvent.click(page.getByRole('button', { name: /끌어서/ }));
  await expect.element(page.getByRole('option', { name: '삭제' })).toBeVisible();
  const gap = () => {
    const handle = page.getByRole('button', { name: /끌어서/ }).element().getBoundingClientRect();
    return handle.top - opened.container.querySelector('p')!.getBoundingClientRect().top;
  };
  const before = gap();
  window.scrollBy(0, 60);
  await expect.poll(() => window.scrollY).toBeGreaterThan(0);
  await expect.poll(gap).toBeCloseTo(before, 0);
});

test('골라 둔 여러 블록을 함께 끈다. 단계가 달라도 된다', async () => {
  const opened = await openEditor('첫째\n\n- 하나\n- 둘\n\n문단\n');
  opened.cursorAfter('둘');
  await userEvent.keyboard('{Escape}{Shift>}{ArrowDown}{/Shift}');
  await userEvent.hover(page.getByText('문단'));
  await userEvent.dragAndDrop(page.getByRole('button', { name: /끌어서/ }), page.getByText('첫째'), { targetPosition: { x: 5, y: 2 } });
  await expect.poll(opened.markdown).toBe('- 둘\n\n문단\n\n첫째\n\n- 하나\n');
  // 옮긴 블록이 골라진 채로 남는다
  await expect.poll(() => opened.container.querySelectorAll('.dd-selected-block').length).toBe(2);
});

test('목록의 항목 여럿을 목록 안에서 끈다', async () => {
  const opened = await openEditor('- 하나\n- 둘\n- 셋\n');
  opened.cursorAfter('둘');
  await userEvent.keyboard('{Escape}{Shift>}{ArrowDown}{/Shift}');
  await userEvent.hover(page.getByText('셋'));
  await userEvent.dragAndDrop(page.getByRole('button', { name: /끌어서/ }), page.getByText('하나'), { targetPosition: { x: 2, y: 1 } });
  await expect.poll(opened.markdown).toBe('- 둘\n- 셋\n- 하나\n');
});
