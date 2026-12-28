import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

let app: RunningApp;
let other: string;
beforeAll(async () => {
  app = await launchApp({ '가.md': '# 가', '하위/나.md': '나' }, { args: ['--agent-provider=scripted'] });
  other = join(dirname(app.vault), '둘째 폴더');
  mkdirSync(other);
  writeFileSync(join(other, '둘째 글.md'), '둘째');
  await app.page.getByRole('treeitem', { name: /가/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-workspaces.png' }))));

const pickNext = (folder: string | null) =>
  app.electron.evaluate(({ dialog }, path) => void (dialog.showOpenDialog = async () => ({ canceled: path === null, filePaths: path === null ? [] : [path] })), folder);
const profile = () => app.page.locator('.app-profile-name');
const manager = () => app.page.getByRole('dialog', { name: '작업 폴더 관리' });
const openManager = async () => {
  await profile().click();
  await app.page.getByRole('menuitem', { name: '작업 폴더 관리' }).click();
  await manager().waitFor();
};

it('왼쪽 아래에서 폴더를 바꾼다. 고르다 그만두면 그대로다', async () => {
  await profile().click();
  await app.page.getByRole('menuitemcheckbox', { name: '작업 폴더', exact: true }).waitFor();
  await until(async () => expect(await profile().getAttribute('title')).toContain('파일 2개, 폴더 1개'));
  await app.page.screenshot({ path: 'out/e2e/workspace-menu.png' });
  await pickNext(null);
  await app.page.getByRole('menuitem', { name: /작업 폴더 열기/ }).click();
  await app.page.getByRole('treeitem', { name: /하위/ }).waitFor();
  await pickNext(other);
  await app.page.keyboard.press('Control+O');
  await app.page.getByRole('treeitem', { name: /둘째 글/ }).waitFor();
  await profile().click();
  await app.page.getByRole('menuitemcheckbox', { name: '작업 폴더', exact: true }).click();
  await app.page.getByRole('treeitem', { name: /하위/ }).waitFor();
});

it('새 폴더를 만들어 연다. 쓸 수 없는 이름은 까닭을 보인다', async () => {
  await openManager();
  const name = manager().getByRole('textbox', { name: '이름' });
  await name.fill('새:폴더');
  await manager().getByRole('alert').getByText('쓸 수 없습니다').waitFor();
  expect(await manager().getByRole('button', { name: '둘 곳 고르고 만들기' }).isDisabled()).toBe(true);
  await app.page.screenshot({ path: 'out/e2e/workspace-manager.png' });
  await name.fill('새 폴더');
  await pickNext(dirname(app.vault));
  await manager().getByRole('button', { name: '둘 곳 고르고 만들기' }).click();
  await manager().waitFor({ state: 'detached' });
  await until(async () => expect(await profile().innerText()).toBe('새 폴더'));
  expect(existsSync(join(dirname(app.vault), '새 폴더'))).toBe(true);
});

const menuOf = async (name: string, item: string) => {
  await manager().getByRole('button', { name: `${name} 더 보기`, exact: true }).click();
  await app.page.getByRole('menuitem', { name: item }).click();
};

it('열린 폴더의 이름을 바꿔도 열어 둔 문서와 색인이 이어진다', async () => {
  await profile().click();
  await app.page.getByRole('menuitemcheckbox', { name: '둘째 폴더', exact: true }).click();
  await app.page.getByRole('treeitem', { name: /둘째 글/ }).click();
  await app.page.locator('.tiptap', { hasText: '둘째' }).click();
  await app.page.keyboard.press('Control+End');
  await app.page.keyboard.type(' 덧붙임');
  await openManager();
  await menuOf('둘째 폴더', '이름 바꾸기');
  await app.page.screenshot({ path: 'out/e2e/workspace-rename.png' });
  await manager().getByRole('textbox', { name: '새 이름' }).fill('바꾼 폴더');
  await app.page.keyboard.press('Enter');
  await until(async () => expect(await profile().innerText()).toBe('바꾼 폴더'));
  const renamed = join(dirname(other), '바꾼 폴더');
  expect(existsSync(other)).toBe(false);
  expect(readFileSync(join(renamed, '둘째 글.md'), 'utf8')).toContain('덧붙임');
  other = renamed;
  await app.page.keyboard.press('Escape');
  await manager().waitFor({ state: 'detached' });
  await app.page.locator('.tiptap', { hasText: '덧붙임' }).waitFor();
  const found = (await callHost(app.page, 'workbench.index.search', { text: '덧붙임' })) as { groups: { uri: string }[] };
  expect(found.groups.map(({ uri }) => uri)).toEqual(['둘째 글.md']);
});

it('다른 곳으로 옮기고, 밖에서 옮긴 것은 다시 잇는다', async () => {
  const place = join(dirname(app.vault), '새 자리');
  mkdirSync(place);
  await pickNext(place);
  await openManager();
  await menuOf('바꾼 폴더', '다른 곳으로 옮기기');
  await until(() => expect(existsSync(join(place, '바꾼 폴더', '둘째 글.md'))).toBe(true));
  await manager().getByText(/새 자리$/).waitFor();
  await manager().getByRole('button', { name: /^새 폴더/ }).first().click();
  await until(async () => expect(await profile().innerText()).toBe('새 폴더'));
  // 떠난 폴더는 앱이 쥐고 있지 않다
  const moved = join(place, '밖에서 옮김');
  await until(() => renameSync(join(place, '바꾼 폴더'), moved));
  await openManager();
  await manager().getByText(/폴더가 없어졌거나 옮겨졌습니다/).waitFor();
  await pickNext(moved);
  await menuOf('바꾼 폴더', '폴더 다시 잇기');
  await manager().getByRole('button', { name: /^밖에서 옮김/ }).first().click();
  await app.page.locator('.tiptap', { hasText: '덧붙임' }).waitFor();
});

it('목록에서 빼도 파일은 남는다', async () => {
  await openManager();
  await menuOf('작업 폴더', '목록에서 빼기');
  await app.page.getByRole('alertdialog').getByRole('button', { name: '목록에서 빼기' }).click();
  await until(async () => expect(await manager().getByRole('list', { name: '작업 폴더' }).getByRole('listitem').count()).toBe(2));
  expect(existsSync(join(app.vault, '가.md'))).toBe(true);
  await pickNext(app.vault);
  await manager().getByRole('button', { name: '폴더 고르기' }).click();
  await app.page.getByRole('treeitem', { name: /하위/ }).waitFor();
});

it('에이전트가 일하는 중이면 떠나기 전에 묻는다', async () => {
  if (!(await app.page.locator('.agent-composer').isVisible())) await app.page.getByRole('button', { name: /오른쪽 칸/ }).click();
  await app.page.getByRole('tab', { name: /AI 채팅/ }).click();
  await app.page.locator('.agent-composer').getByRole('textbox').fill('!wait 60000');
  await app.page.keyboard.press('Enter');
  await app.page.locator('.agent-composer').getByRole('button', { name: /멈추|중지|정지/ }).waitFor();
  await profile().click();
  await app.page.getByRole('menuitemcheckbox', { name: '새 폴더' }).click();
  const question = app.page.getByRole('alertdialog', { name: '다른 작업 폴더로 갈까요?' });
  await question.getByRole('button', { name: '취소' }).click();
  await app.page.getByRole('treeitem', { name: /하위/ }).waitFor();
  await profile().click();
  await app.page.getByRole('menuitemcheckbox', { name: '새 폴더' }).click();
  await question.getByRole('button', { name: '멈추고 가기' }).click();
  await until(async () => expect(await profile().innerText()).toBe('새 폴더'));
});

it('설정과 도움말을 왼쪽 아래에서 연다', async () => {
  await app.page.locator('.app-profile').getByRole('button', { name: '설정' }).click();
  const settings = app.page.locator('.app-settings');
  await settings.getByRole('combobox', { name: '화면의 밝기' }).click();
  await app.page.getByRole('option', { name: '어둡게' }).click();
  await until(async () => expect(await app.page.evaluate(() => (globalThis as any).document.documentElement.dataset.theme)).toBe('dark'));
  await app.page.screenshot({ path: 'out/e2e/settings.png' });
  await settings.getByRole('button', { name: '문서와 링크' }).click();
  await settings.getByRole('switch', { name: '이름을 바꾸면 링크도 고치기' }).click();
  await settings.getByRole('button', { name: '에이전트' }).click();
  await settings.getByRole('heading', { name: '에이전트 설정' }).waitFor();
  await app.page.locator('.app-profile').getByRole('button', { name: '도움말' }).click();
  await app.page.locator('.app-help').getByText('문서 잇기').waitFor();
  await app.page.screenshot({ path: 'out/e2e/help.png' });
  expect(app.errors).toEqual([]);
});
