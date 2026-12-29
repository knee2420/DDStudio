import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { sampleServices } from '../../../dev/sampleServices';
import { openEditor } from '../../openEditor';

const handle = () => page.getByRole('button', { name: '블록 메뉴 열기' });

test('끌어서 옮긴다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n\n셋째\n');
  await userEvent.hover(page.getByText('셋째'));
  await userEvent.dragAndDrop(handle(), page.getByText('첫째'), { targetPosition: { x: 5, y: 2 }, steps: 5 });
  await expect.poll(opened.markdown).toBe('셋째\n\n첫째\n\n둘째\n');
});

test('목록의 항목 하나를 지운다', async () => {
  const opened = await openEditor('- 하나\n- 둘\n- 셋\n');
  await userEvent.hover(page.getByText('둘'));
  await userEvent.click(handle());
  await userEvent.click(page.getByRole('menuitem', { name: '삭제' }));
  await expect.poll(opened.markdown).toBe('- 하나\n- 셋\n');
});

test('읽기 전용이면 뜨지 않는다', async () => {
  await openEditor('첫째\n', { editable: false });
  await userEvent.hover(page.getByText('첫째'));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(handle().elements()).toHaveLength(0);
});

test('종류를 바꾸고, 복제하고, 앱의 일은 그 블록의 글을 고른 뒤에 한다', async () => {
  let picked = '';
  const services = Object.assign(sampleServices(), { blockActions: () => [{ id: 'ask', label: '물어보기', run: () => void (picked = document.getSelection()!.toString()) }] });
  const opened = await openEditor('첫째\n\n- 둘째\n  - 하위\n', { services });
  const choose = async (text: string, name: string) => {
    await userEvent.hover(page.getByText(text, { exact: true }).first());
    await userEvent.click(handle());
    await userEvent.click(page.getByRole('menuitem', { name, exact: true }));
  };
  await choose('첫째', '물어보기');
  await expect.poll(() => picked).toBe('첫째');
  await choose('첫째', '다른 블록으로');
  await userEvent.click(page.getByRole('menuitem', { name: '제목2', exact: true }));
  await expect.poll(opened.markdown).toBe('## 첫째\n\n- 둘째\n  - 하위\n');
  // 고른 글의 도구 막대가 다음 줄을 덮지 않게
  opened.editor.setTextCursorPosition(opened.editor.document[0]!, 'start');
  await choose('둘째', '복제');
  await expect.poll(opened.markdown).toBe('## 첫째\n\n- 둘째\n  - 하위\n- 둘째\n  - 하위\n');
});

test('메뉴를 열면 대상 블록이 강조되고 작업 검색으로 항목을 걸러낸다', async () => {
  const opened = await openEditor('첫째 블록\n\n둘째 블록\n');
  await userEvent.hover(page.getByText('둘째 블록'));
  await userEvent.click(handle());
  const blockOuter = opened.editor.domElement?.querySelector('.bn-block-outer[data-menu-open="true"]');
  expect(blockOuter?.textContent).toContain('둘째 블록');
  const search = page.getByRole('searchbox', { name: '작업 검색…' });
  await userEvent.fill(search, '복제');
  expect(page.getByRole('menuitem', { name: '복제' }).elements()).toHaveLength(1);
  expect(page.getByRole('menuitem', { name: '삭제' }).elements()).toHaveLength(0);
});

test('메뉴를 열면 바로 찾고, 화살표로 내려가고, Enter로 고른다', async () => {
  const opened = await openEditor('첫째\n\n둘째\n');
  const open = async () => {
    await userEvent.hover(page.getByText('첫째').first());
    await userEvent.click(handle());
    await expect.element(page.getByRole('searchbox', { name: '작업 검색…' })).toHaveFocus();
  };
  await open();
  await userEvent.keyboard('{ArrowDown}');
  await expect.element(page.getByRole('menuitem').first()).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  await expect.poll(() => page.getByRole('menuitem').elements().length).toBe(0);
  await open();
  await userEvent.keyboard('복제{Enter}');
  await expect.poll(opened.markdown).toBe('첫째\n\n첫째\n\n둘째\n');
});
