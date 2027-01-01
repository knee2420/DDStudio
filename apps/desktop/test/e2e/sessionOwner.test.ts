import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

// 대화는 언제나 로그인한 계정의 것이다
let app: RunningApp;
beforeAll(async () => {
  mkdirSync('out/e2e', { recursive: true });
  app = await launchApp({ '글.md': '# 글\n' }, { args: ['--agent-provider=scripted'] });
  await openChat();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail') await app.page.screenshot({ path: 'out/e2e/failed-sessionOwner.png' });
});
const chat = () => app.page.locator('.app-chat');
const last = () => chat().locator('.agent-message[data-role="assistant"]').last();
const rows = () => chat().getByRole('navigation').locator('.agent-list-item');
async function openChat() {
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
  await app.page.getByRole('button', { name: 'AI 채팅' }).or(chat()).first().waitFor();
  if (!(await chat().isVisible())) await app.page.getByRole('button', { name: 'AI 채팅' }).first().click();
  await chat().locator('textarea.agent-input').waitFor();
}
const send = async (...lines: string[]) => {
  await chat().locator('textarea.agent-input').fill(lines.join('\n'));
  await chat().locator('textarea.agent-input').press('Enter');
};
interface Info { conversationId: string; title: string; ownerId: string; archived: boolean }
const saved = async () => ((await callHost(app.page, 'workbench.conversation.list', {})) as { conversations: Info[] }).conversations;
const signOut = async () => {
  await callHost(app.page, 'workbench.auth.signOut', {});
  await chat().locator('textarea.agent-input').waitFor({ state: 'detached' });
};
const signIn = async (devAccount: string) => {
  await callHost(app.page, 'workbench.auth.signIn', { devAccount });
  await chat().locator('textarea.agent-input').waitFor();
};

it('답을 쓰는 중에 로그아웃해도, 다시 들어오면 그때까지 쓴 답이 있다', async () => {
  await send('짧은 일', '첫 답');
  await last().getByText('첫 답').waitFor();
  await chat().getByRole('button', { name: '새 대화', exact: true }).first().click();
  await send('긴 일', '중간까지 쓴 답', '!wait 60000');
  await last().getByText('중간까지 쓴 답').waitFor();
  await signOut();
  expect(await saved()).toEqual([]);
  await signIn('premium');
  await last().getByText('중간까지 쓴 답').waitFor();
  expect(await last().innerText()).not.toContain('앱이 꺼졌습니다');
  await app.page.screenshot({ path: 'out/e2e/sessionOwner-back.png' });
});

it('답을 쓰는 중에 앱을 닫아도 그때까지 쓴 답이 있다', async () => {
  await send('또 긴 일', '닫기 전에 쓴 답', '!wait 60000');
  await last().getByText('닫기 전에 쓴 답').waitFor();
  await app.restart();
  await openChat();
  await last().getByText('닫기 전에 쓴 답').waitFor();
  expect(await last().innerText()).not.toContain('앱이 꺼졌습니다');
});

it('다른 계정에는 보이지 않고, 돌아오면 그대로 있다', async () => {
  await signOut();
  await signIn('pro');
  expect(await saved()).toEqual([]);
  await signOut();
  await signIn('premium');
  await until(async () => expect(await saved()).toHaveLength(2));
});

it('계정이 없던 때의 대화와 보관 표시가 처음 로그인한 계정으로 옮겨진다', async () => {
  const [recent, old] = await saved();
  await app.electron.close();
  // 예전 버전이 남긴 모양으로 되돌린다
  const db = new DatabaseSync(join(dirname(app.vault), 'data', 'store.db'));
  db.exec("update session_meta set owner_id = 'local', archived = 0");
  const row = db.prepare('select workspace_id, layout_json from workspace_snapshots where layout_json is not null').get() as { workspace_id: string; layout_json: string };
  const layout = JSON.parse(row.layout_json) as { panels: { views?: Record<string, unknown> } };
  layout.panels.views = { ...layout.panels.views, chat: { permission: 'ask', archived: [old!.conversationId, '다른 계정의 대화'] } };
  db.prepare('update workspace_snapshots set layout_json = ? where workspace_id = ?').run(JSON.stringify(layout), row.workspace_id);
  db.close();

  await app.restart();
  await openChat();
  const expected = [[recent!.conversationId, false], [old!.conversationId, true]];
  await until(async () => expect((await saved()).map(({ conversationId, archived }) => [conversationId, archived])).toEqual(expected));
  await chat().getByRole('button', { name: '대화 기록' }).click();
  await chat().getByText('보관한 대화 (1)').or(chat().locator('.agent-list-archived')).first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/sessionOwner-moved.png' });

  // 한 번 옮긴 뒤에는 사람이 되돌린 것을 다시 보관하지 않는다
  await chat().locator('.agent-list-archived').getByRole('button', { name: /^보관함/ }).click();
  await rows().last().hover();
  await rows().last().getByRole('button', { name: /보관 해제|되돌리기|꺼내기/ }).click();
  await until(async () => expect((await saved()).some(({ archived }) => archived)).toBe(false));
  await app.page.waitForTimeout(800);
  await app.restart();
  await openChat();
  await app.page.waitForTimeout(800);
  expect((await saved()).some(({ archived }) => archived)).toBe(false);
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
