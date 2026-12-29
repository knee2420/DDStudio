import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

// 로그인 → 요금제 → 화면 → 본체까지 등급대로 갈리는지. 켤 때 정하지 않고 화면에서 로그인한다
const API_BACKEND = 'openaiApi';
let app: RunningApp;
const folders: string[] = [];
beforeAll(async () => {
  app = await launchApp({ '글.md': '# 글\n\n고객은 늘었다.\n' }, { plan: null, args: ['--agent-provider=scripted'] });
  for (let index = 1; index <= 11; index += 1) {
    const folder = join(dirname(app.vault), `폴더 ${index}`);
    mkdirSync(folder);
    writeFileSync(join(folder, `글 ${index}.md`), `${index}`);
    folders.push(folder);
  }
  await app.page.getByRole('treeitem', { name: /글/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-plans.png' }))));

const settings = () => app.page.locator('.app-account-page');
const upgrade = () => app.page.locator('.app-upgrade');
const openAccount = async () => {
  await app.page.locator('.app-account').click();
  await settings().waitFor();
};
const signIn = async (title: string) => {
  await openAccount();
  if ((await settings().getByRole('button', { name: '로그아웃' }).count()) > 0) await settings().getByRole('button', { name: '로그아웃' }).click();
  await settings().getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const showChat = async () => {
  const tab = app.page.getByRole('tab', { name: /AI 채팅/ });
  await ((await tab.count()) > 0 ? tab.click() : app.page.getByRole('button', { name: 'AI 채팅' }).click());
};
const request = (taskId: string) => ({
  taskId, conversationId: 'chat', prompt: '안녕', context: [], activeDocument: null, openDocuments: [], snapshotIds: [], claimId: null, allowed: [],
  scope: { uris: [], sourceIds: [], web: 'off' }, permission: 'ask', limits: { minutes: 1, rounds: 1, cost: null }, previousReview: [], resume: false,
});
const begin = (taskId: string) => callHost(app.page, 'workbench.agent.begin', { request: request(taskId) });
const openFolder = async (folder: string) => {
  await app.electron.evaluate(({ dialog }, path) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })), folder);
  await app.page.keyboard.press('Control+O');
};
const closeUpgrade = async () => {
  await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
  await upgrade().waitFor({ state: 'detached' });
};
const opened = (index: number) => app.page.getByRole('treeitem', { name: new RegExp(`글 ${index}`) }).waitFor();
let count = 1;
const fillTo = async (max: number) => {
  for (; count < max; count += 1) {
    await openFolder(folders[count - 1]!);
    await opened(count);
  }
};

it('로그인하지 않아도 글을 쓰고 저장한다. AI는 까닭을 보이고 막힌다', async () => {
  await app.page.getByRole('treeitem', { name: /글/ }).click();
  const editor = app.page.locator('.app-block-editor [contenteditable="true"]').first();
  await editor.getByText('고객은 늘었다.').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 많이.');
  await until(() => expect(readFileSync(join(app.vault, '글.md'), 'utf8')).toContain('늘었다. 많이.'));
  await showChat();
  await app.page.locator('.app-plan-notice[data-feature="ai.composer"]').getByText('베이직부터 됩니다').waitFor();
  expect(await app.page.locator('.app-chat').count()).toBe(0);
  await app.page.screenshot({ path: 'out/e2e/plan-signed-out.png' });
  await app.page.getByRole('button', { name: '로그인하기' }).click();
  await upgrade().getByRole('button', { name: '로그인하기' }).click();
  await settings().waitFor();
});

it('화면을 거치지 않고 본체를 불러도 막힌다', async () => {
  await expect(begin('task_none')).rejects.toThrow(/베이직부터 됩니다. 먼저 로그인/);
  await signIn('무료');
  await expect(begin('task_free')).rejects.toThrow(/베이직부터 됩니다/);
});

it('무료: 단축키로 마킹해도 막히고, 작업 폴더는 하나다', async () => {
  await app.page.getByRole('tab', { name: '글', exact: true }).first().click().catch(() => app.page.getByRole('treeitem', { name: /글/ }).click());
  await app.page.keyboard.press('Control+Alt+M');
  await upgrade().getByRole('heading', { name: '자료에 마킹' }).first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/plan-upgrade.png' });
  await closeUpgrade();
  await openFolder(folders[0]!);
  await upgrade().getByText('「베이직」부터').waitFor();
  await closeUpgrade();
});

it('베이직: AI가 바로 열리고, 작업 폴더는 다섯까지. API 연결은 프리미엄부터', async () => {
  await signIn('베이직');
  await showChat();
  await app.page.locator('.app-chat textarea.agent-input').waitFor();
  await begin('task_basic');
  await callHost(app.page, 'workbench.agent.end', { taskId: 'task_basic', how: 'done' });
  await expect(callHost(app.page, 'workbench.agentBackends.select', { id: API_BACKEND })).rejects.toThrow(/프리미엄부터/);
  await app.page.locator('.app-settings nav').getByRole('button', { name: '에이전트', exact: true }).click();
  await app.page.getByRole('region', { name: '다른 모델 서버', exact: true }).getByRole('button', { name: '이것으로 쓰기' }).click();
  await upgrade().getByText('「프리미엄」부터').waitFor();
  await closeUpgrade();
  await fillTo(5);
  await openFolder(folders[4]!);
  await upgrade().getByText('「프로」부터').waitFor();
  await closeUpgrade();
});

it('프로: 열까지', async () => {
  await signIn('프로');
  await fillTo(10);
  await openFolder(folders[9]!);
  await upgrade().getByText('「프리미엄」부터').waitFor();
  await closeUpgrade();
});

it('프리미엄: 제한이 없다', async () => {
  await signIn('프리미엄');
  await fillTo(12);
  await showChat();
  await app.page.locator('.app-chat textarea.agent-input').waitFor();
  await openAccount();
  await app.page.screenshot({ path: 'out/e2e/plan-premium.png' });
});

it('껐다 켜도 로그인이 남고, 등급을 내려도 있던 폴더는 열린다', async () => {
  await app.restart();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe('프리미엄'));
  await signIn('무료');
  await showChat();
  await app.page.locator('.app-plan-notice[data-feature="ai.composer"]').waitFor();
  await openFolder(folders[0]!);
  await opened(1);
  expect(app.errors).toEqual([]);
});
