import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

const PLAN = ':::syncedBlock {target="여행 계획" block="plan"} :::\n';

test('원본의 블록을 보여 주고, 고치면 원본에 저장한다', async () => {
  const opened = await openEditor(PLAN);
  const before = opened.services.documents.get('여행 계획')!;
  await userEvent.click(page.getByText('첫날은 쉬고 둘째 날에 움직인다.'));
  await userEvent.keyboard('{End} 셋째 날도.');
  await expect.poll(() => opened.services.documents.get('여행 계획')).toBe(before.replace('움직인다.', '움직인다. 셋째 날도.'));
  // 이 문서는 바뀌지 않는다
  expect(opened.markdown()).toBe(PLAN);
});

test('원본이 바깥에서 바뀌면 따라 바뀐다', async () => {
  const opened = await openEditor(PLAN);
  await opened.services.writeDocument!('여행 계획', ':::syncedSource {#plan}\n\n새 내용\n\n:::\n');
  await expect.element(page.getByText('새 내용')).toBeVisible();
});

test('없는 블록이면 알려 준다', async () => {
  await openEditor(':::syncedBlock {target="여행 계획" block="none"} :::\n');
  await expect.element(page.getByText('문서를 찾을 수 없습니다')).toBeVisible();
});

test('동기화 블록으로 복사: 잡은 항목만 원본으로 감싸고, 붙여 넣을 동기화 블록을 복사한다', async () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const opened = await openEditor('- 하나\n- 둘\n');
  await userEvent.hover(page.getByText('둘'));
  await userEvent.click(page.getByRole('button', { name: '블록 메뉴 열기' }));
  await userEvent.click(page.getByRole('menuitem', { name: '동기화 블록으로 복사' }));
  const id = /^- 하나\n\n:::syncedSource \{#(\w+)\}\n\n- 둘\n\n:::\n$/.exec(opened.markdown())?.[1];
  expect(id).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(`:::syncedBlock {target="지금 문서" block="${id}"} :::\n`);
});
