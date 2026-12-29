import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';
import markdown from './roundtrip.md?raw';

test('제목과 목록을 접고 펼친다. 파일은 그대로다', async () => {
  const { container, markdown: saved } = await openEditor(markdown);
  await expect.element(page.getByText('첫 절의 글')).toBeVisible();
  const buttons = () => [...container.querySelectorAll<HTMLElement>('.dd-fold')];
  expect(buttons()).toHaveLength(4);
  buttons()[1].click();
  await expect.element(page.getByText('첫 절의 글')).not.toBeVisible();
  await expect.element(page.getByText('둘째 절', { exact: true })).toBeVisible();
  buttons()[1].click();
  await expect.element(page.getByText('첫 절의 글')).toBeVisible();
  buttons()[3].click();
  await expect.element(page.getByText('딸린 항목')).not.toBeVisible();
  expect(saved()).toBe(markdown);
});

test('접힌 곳에 커서가 들어가면 펼친다', async () => {
  const { container, editor } = await openEditor(markdown);
  await expect.poll(() => container.querySelectorAll('.dd-fold').length).toBe(4);
  container.querySelectorAll<HTMLElement>('.dd-fold')[1].click();
  await expect.element(page.getByText('첫 절의 글')).not.toBeVisible();
  let at = 0;
  editor.state.doc.descendants((node, pos) => void (node.text === '첫 절의 글' && (at = pos)));
  editor.commands.setTextSelection(at + 1);
  await expect.element(page.getByText('첫 절의 글')).toBeVisible();
});
