import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { sampleServices } from '../../../../../dev/sampleServices';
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

const TEXT = '첫날은 쉬고 둘째 날에 움직인다.';
const box = () => document.querySelector<HTMLElement>('.dd-synced')!;
const visible = (selector: string) => getComputedStyle(box().querySelector(selector)!).opacity;

test('상자를 통째로 골라 둔 뒤에 안을 눌러도 커서가 보이고 바탕이 칠해지지 않는다', async () => {
  const { editor } = await openEditor(`앞 글\n\n${PLAN}`);
  await expect.element(page.getByText(TEXT)).toBeVisible();
  let at = -1;
  editor.state.doc.descendants((node, pos) => void (node.type.name === 'syncedBlock' && (at = pos)));
  editor.view.focus();
  editor.commands.setNodeSelection(at);
  expect(editor.view.dom.classList).toContain('ProseMirror-hideselection');
  await userEvent.click(page.getByText(TEXT));
  // 바깥의 선택은 남아 있어도 된다. 안의 커서가 보여야 한다
  expect(editor.view.dom.classList).toContain('ProseMirror-hideselection');
  expect(getComputedStyle(page.getByText(TEXT).element()).caretColor).not.toBe('rgba(0, 0, 0, 0)');
  expect(getComputedStyle(box(), '::after').content).toBe('none');
});

test('글 폭을 다 쓰고, 빈 줄과 들여쓰기 줄이 없다', async () => {
  const { editor } = await openEditor(`앞 글\n\n${PLAN}`);
  await expect.element(page.getByText(TEXT)).toBeVisible();
  const group = editor.view.dom.querySelector('.bn-block-group')!;
  expect(box().offsetWidth).toBe(Math.round(group.getBoundingClientRect().width));
  expect(box().offsetHeight).toBeLessThan(50);
  expect(getComputedStyle(box().querySelector('.bn-block-outer')!, '::before').content).toBe('none');
});

test('도구: 마우스를 올리면 뜨고, 이어진 문서를 연다', async () => {
  const opened = await openEditor(`앞 글\n\n${PLAN}`);
  opened.services.documents.set('회의록', PLAN);
  await expect.element(page.getByText(TEXT)).toBeVisible();
  await userEvent.hover(page.getByText(TEXT));
  await expect.poll(() => visible('.dd-synced-bar')).toBe('1');
  await userEvent.click(page.getByRole('button', { name: '원본: 여행 계획' }));
  await userEvent.click(page.getByRole('menuitem', { name: /회의록/ }));
  expect(opened.services.calls).toEqual(['문서 열기: 회의록']);
});

test('원본의 도구: 몇 문서에 이어졌는지 보이고, 풀면 글만 남는다', async () => {
  const services = sampleServices();
  services.documents.set('회의록', ':::syncedBlock {target="지금 문서" block="a"} :::\n');
  const opened = await openEditor('앞 글\n\n:::syncedSource {#a}\n\n원본 글\n\n:::\n\n끝\n', { services });
  opened.cursorAfter('원본');
  await expect.element(page.getByRole('button', { name: '1개 문서에 동기화' })).toBeVisible();
  await userEvent.click(page.getByRole('button', { name: '더 보기' }));
  await expect.element(page.getByText('이어진 문서에서는 이 글이 보이지 않게 됩니다')).toBeVisible();
  await userEvent.click(page.getByRole('menuitem', { name: '동기화 풀기' }));
  expect(opened.markdown()).toBe('앞 글\n\n원본 글\n\n끝\n');
});

test('넣은 쪽의 도구: 복사하고, 풀면 보이던 글이 이 문서의 글이 된다', async () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const opened = await openEditor(`앞 글\n\n${PLAN}`);
  const before = opened.services.documents.get('여행 계획');
  await expect.element(page.getByText(TEXT)).toBeVisible();
  await userEvent.hover(page.getByText(TEXT));
  await userEvent.click(page.getByRole('button', { name: '동기화 블록 복사' }));
  expect(writeText).toHaveBeenCalledWith(PLAN);
  await userEvent.click(page.getByRole('button', { name: '더 보기' }));
  await userEvent.click(page.getByRole('menuitem', { name: '동기화 풀기' }));
  expect(opened.markdown()).toBe(`앞 글\n\n${TEXT}\n`);
  expect(opened.services.documents.get('여행 계획')).toBe(before);
});
