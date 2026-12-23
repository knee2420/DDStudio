import '../dev/styles.css';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let root: Root;
beforeEach(async () => {
  window.location.hash = '';
  const host = document.createElement('div');
  host.style.height = '850px';
  document.body.replaceChildren(host);
  root = createRoot(host);
  root.render(<App />);
  await expect.element(editor).toHaveValue(expect.stringContaining('Memory Sandbox'));
});
afterEach(() => root.unmount());

const row = (name: string) => page.getByRole('treeitem', { name, exact: true });
const button = (name: string) => page.getByRole('button', { name, exact: true });
const editor = page.getByLabelText('파일 내용 편집');
const rename = async (name: string) => {
  await page.getByLabelText('새 이름').fill(name);
  await userEvent.keyboard('{Enter}');
};

it('파일을 만들면 트리에 나타나고 폴더가 펼쳐진다', async () => {
  await expect.element(row('README.md')).toBeVisible();
  await button('추가').click();
  await expect.element(row('draft.md')).toHaveAttribute('aria-selected', 'true');
  await expect.element(row('notes')).toHaveAttribute('aria-expanded', 'true');
});

it('열어 둔 파일의 이름을 바꾼 뒤 저장하면 새 이름에 저장된다', async () => {
  await row('README.md').click();
  await userEvent.keyboard('{F2}');
  await rename('소개.md');
  await expect.element(row('소개.md')).toBeVisible();
  await editor.fill('바뀐 내용');
  await button('저장 (expectedVersion 검증)').click();
  await expect.element(page.getByText('원자적 저장 완료').first()).toBeVisible();
  await expect.element(row('README.md')).not.toBeInTheDocument();
});

it('이미 있는 이름으로는 바꿀 수 없다', async () => {
  await row('docs').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /이름 바꾸기/ }).click();
  await page.getByLabelText('새 이름').fill('assets');
  await expect.element(page.getByRole('alert')).toMatchTextContent(/같은 이름이 이미 있습니다/);
  await userEvent.keyboard('{Escape}');
  await expect.element(row('docs')).toBeVisible();
});

it('새 폴더를 만들어 이름을 정하고 파일을 끌어 넣는다', async () => {
  await row('README.md').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '새 폴더' }).click();
  await rename('보관');
  await expect.element(row('보관')).toHaveAttribute('aria-expanded', 'false');
  await row('README.md').dropTo(row('보관'));
  await expect.element(row('README.md')).not.toBeInTheDocument();
  await row('보관').click();
  await expect.element(row('README.md')).toHaveAttribute('aria-level', '2');
});

it('같은 이름이 있는 폴더로 옮기면 막고 원래 자리에 둔다', async () => {
  await page.getByPlaceholder('경로 입력...').fill('docs/README.md');
  await button('추가').click();
  await expect.element(row('README.md').nth(1)).toBeVisible();
  await page.getByRole('treeitem', { name: 'README.md', exact: true }).nth(1).dropTo(row('docs'));
  await expect.element(page.getByRole('alert')).toMatchTextContent(/이미 존재합니다/);
  expect(document.querySelectorAll('[role=treeitem][aria-label="README.md"]')).toHaveLength(2);
});

it('Ctrl+P로 파일을 찾아 열고, 본문에서 찾은 줄로 간다', async () => {
  await editor.click();
  await userEvent.keyboard('{Control>}p{/Control}');
  await page.getByRole('combobox', { name: '명령 팔레트' }).fill('spec');
  await expect.element(page.getByRole('option')).toMatchTextContent(/spec\.md/);
  await userEvent.keyboard('{Enter}');
  await expect.element(editor).toHaveValue(expect.stringContaining('# Spec'));
  await expect.element(row('spec.md')).toHaveAttribute('aria-selected', 'true');

  await button('본문 검색').click();
  await page.getByRole('textbox', { name: '검색' }).fill('인메모리');
  await page.getByRole('treeitem', { name: /^3: / }).click();
  await expect.element(editor).toHaveValue(expect.stringContaining('Memory Sandbox'));
  await expect.element(editor).toHaveFocus();
});
