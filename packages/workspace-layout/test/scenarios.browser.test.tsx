import '../dev/styles.css';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';
import { SAMPLE_COMPONENTS, SAMPLE_REGISTRY } from '../dev/sampleWorkspace';
import { WorkspaceShell, type WorkspaceShellHandle } from '../src/react';

let root: Root;
beforeEach(async () => {
  await page.viewport(1400, 900);
  localStorage.clear();
  window.location.hash = '';
  const host = document.createElement('div');
  host.style.height = '900px';
  document.body.replaceChildren(host);
  root = createRoot(host);
});
afterEach(() => root.unmount());

const row = (name: string) => page.getByRole('treeitem', { name, exact: true });
const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const tabs = () => [...document.querySelectorAll('.dv-tab')].map((tab) => tab.textContent?.trim());
const openApp = async () => {
  root.render(<App />);
  await expect.element(row('architecture.md')).toBeVisible();
};

it('탐색기에서 연 문서는 탭 하나로 열리고, 탭을 바꾸면 탐색기가 따라간다', async () => {
  await openApp();
  await row('shortcuts.md').click();
  await expect.poll(tabs).toContain('shortcuts.md');
  await row('shortcuts.md').click();
  expect(tabs().filter((title) => title === 'shortcuts.md')).toHaveLength(1);
  await page.elementLocator([...document.querySelectorAll('.dv-tab')].find((tab) => tab.textContent?.includes('architecture.md'))!).click();
  await expect.element(row('architecture.md')).toHaveAttribute('aria-selected', 'true');
});

it('파일 이름을 바꾸면 열린 탭의 이름도 바뀐다', async () => {
  await openApp();
  await row('architecture.md').click();
  await userEvent.keyboard('{F2}');
  await page.getByLabelText('새 이름').fill('구조.md');
  await userEvent.keyboard('{Enter}');
  await expect.poll(tabs).toContain('구조.md');
  expect(tabs()).not.toContain('architecture.md');
  await row('구조.md').click();
  expect(tabs().filter((title) => title === '구조.md')).toHaveLength(1);
});

it('팔레트로 문서를 열고, 지금 못 쓰는 명령은 막는다', async () => {
  await openApp();
  await userEvent.keyboard('{Control>}p{/Control}');
  const input = page.getByRole('combobox', { name: '명령 팔레트' });
  await input.fill('schema');
  await expect.element(page.getByRole('option')).toMatchTextContent(/layout-schema\.json/);
  await userEvent.keyboard('{Enter}');
  await expect.poll(tabs).toContain('layout-schema.json');

  await userEvent.keyboard('{Control>}k{/Control}');
  await expect.element(page.getByRole('option', { name: /방금 닫은 탭/ })).toHaveAttribute('aria-disabled', 'true');
  await input.fill('>사이드바 전환');
  await userEvent.keyboard('{Enter}');
  await expect.element(row('architecture.md')).not.toBeInTheDocument();
});

it('검색 결과를 누르면 그 문서가 열리고, 보기를 바꿔도 펼침이 남는다', async () => {
  await openApp();
  await row('specs').click();
  await button('검색').click();
  await page.getByRole('textbox', { name: '검색' }).fill('배포');
  await page.getByRole('treeitem', { name: /^1: / }).click();
  await expect.poll(tabs).toContain('release-notes.md');
  await button('파일 탐색기').click();
  await expect.element(row('specs')).toHaveAttribute('aria-expanded', 'false');
  await expect.element(row('docs')).toHaveAttribute('aria-expanded', 'true');
});

it('저장하지 않은 탭은 묻고 닫는다', async () => {
  await openApp();
  await page.elementLocator([...document.querySelectorAll('.dv-tab')].find((tab) => tab.textContent?.includes('api-guide.md'))!).click();
  await userEvent.keyboard('{Control>}k{/Control}');
  await page.getByRole('option', { name: /활성 탭 닫기/ }).click();
  await button('계속 편집').click();
  expect(tabs().join()).toContain('api-guide.md');
  await userEvent.keyboard('{Control>}k{/Control}');
  await page.getByRole('option', { name: /활성 탭 닫기/ }).click();
  await button('저장하지 않고 닫기').click();
  await expect.poll(() => tabs().join()).not.toContain('api-guide.md');
});

it('앱을 다시 켜면 탭과 펼침이 돌아오고, 새 탭도 열린다', async () => {
  await openApp();
  await row('shortcuts.md').click();
  await row('docs').click();
  await expect.poll(tabs).toContain('shortcuts.md');
  const before = tabs();
  await button('앱 다시 켜기').click();
  await expect.poll(tabs).toEqual(before);
  await expect.element(row('docs')).toHaveAttribute('aria-expanded', 'false');
  await row('release-notes.md').click();
  await expect.poll(tabs).toContain('release-notes.md');
  await button('처음 상태로').click();
  await expect.element(row('docs')).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(tabs).not.toContain('release-notes.md');
});

async function openShell(): Promise<WorkspaceShellHandle> {
  let shell: WorkspaceShellHandle | undefined;
  root.render(<WorkspaceShell registry={SAMPLE_REGISTRY} components={SAMPLE_COMPONENTS} onReady={(handle) => (shell = handle)} />);
  await expect.poll(() => shell).toBeTruthy();
  return shell!;
}
const ids = (shell: WorkspaceShellHandle) => shell.dockviewApi!.panels.map((panel) => panel.id);

it('하나만 여는 패널은 id를 따로 줘도 하나만 열린다', async () => {
  const shell = await openShell();
  shell.openPanel({ panelId: 'outline:main', panelType: 'outlinePanel' });
  shell.openPanel({ panelType: 'outlinePanel' });
  expect(ids(shell)).toEqual(['outline:main']);
});

it('저장본에 모르는 패널이 섞이거나 깨졌어도 나머지를 연다', async () => {
  const shell = await openShell();
  shell.openPanel({ panelType: 'document', title: '남는 문서' });
  shell.openPanel({ panelType: 'agentPanel', direction: 'right' });
  const json = JSON.stringify(shell.exportSnapshot()).replaceAll('"contentComponent":"agentPanel"', '"contentComponent":"removedPanel"');
  const result = shell.importSnapshot(json);
  expect(result).toMatchObject({ recovered: true, droppedPanels: ['agentPanel:2'] });
  expect(ids(shell)).toEqual(['document:1']);

  const broken = JSON.parse(json) as { dockview: { grid: unknown } };
  broken.dockview.grid = { root: 'x' };
  expect(shell.importSnapshot(JSON.stringify(broken)).recovered).toBe(true);
  shell.openPanel({ panelType: 'document' });
  expect(ids(shell)).toHaveLength(1);
});
