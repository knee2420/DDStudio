import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '보고.md': '# 보고\n\n고객은 늘었다.\n', '메모.md': '# 메모\n\n짧은 글.\n', '자료/조사.md': '# 조사\n\n조사한 글.\n' }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
  await app.page.getByRole('button', { name: 'AI 채팅' }).click();
  await app.page.getByRole('treeitem', { name: /보고/ }).click();
  await app.page.getByRole('treeitem', { name: /메모/ }).click();
  await chip('탭: 열린 탭 2개').waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-context-bar.png' }))));

const chat = () => app.page.locator('.app-chat');
const chip = (name: string | RegExp) => app.page.getByRole('group', { name: '에이전트가 볼 것' }).getByRole('button', { name });
const panel = () => app.page.locator('.app-context-panel');
const choose = async (source: RegExp, choice: RegExp) => {
  await chip(source).click();
  await panel().getByRole('radio', { name: choice }).click();
  await app.page.keyboard.press('Escape');
  await panel().waitFor({ state: 'detached' });
};
const replies = () => chat().locator('.agent-message[data-role="assistant"]');
const send = async (...lines: string[]) => {
  const count = await replies().count();
  await chat().locator('textarea.agent-input').fill(lines.join('\n'));
  await chat().locator('textarea.agent-input').press('Enter');
  await until(async () => expect(await replies().count()).toBe(count + 1));
};
/** 마지막으로 맡긴 일에 실제로 간 것 */
const lastRequest = async () => {
  const { conversations } = (await callHost(app.page, 'workbench.conversation.list', {})) as { conversations: { conversationId: string }[] };
  const loaded = await Promise.all(conversations.map(({ conversationId }) => callHost(app.page, 'workbench.conversation.load', { conversationId }) as Promise<{ messages: { taskId: string | null; at: number }[] }>));
  const last = loaded.flatMap(({ messages }) => messages).filter(({ taskId }) => taskId !== null).sort((a, b) => a.at - b.at).at(-1)!;
  const { run } = (await callHost(app.page, 'workbench.agent.getRun', { taskId: last.taskId })) as { run: { request: { activeDocument: string | null; openDocuments: string[]; scope: { uris: string[]; onlyListed: boolean; web: string }; context: { target: { uri: string | null } }[] } } };
  return run.request;
};

it('처음에는 열린 탭과 폴더 전체를 알리고, 웹은 묻는다', async () => {
  await chip('리소스: 작업 폴더 전체').waitFor();
  await chip('웹: 웹은 묻고').waitFor();
  const [bar, box] = await Promise.all([app.page.getByRole('group', { name: '에이전트가 볼 것' }).boundingBox(), chat().locator('.agent-composer').boundingBox()]);
  expect(box!.y - (bar!.y + bar!.height)).toBeGreaterThanOrEqual(0);
  expect(box!.y - (bar!.y + bar!.height)).toBeLessThan(16);
  expect(Math.abs(box!.x - bar!.x)).toBeLessThan(2);
  await send('처음 말');
  await replies().last().getByText('처음 말').waitFor();
  expect(await lastRequest()).toMatchObject({ activeDocument: '메모.md', openDocuments: ['보고.md', '메모.md'], scope: { uris: [], onlyListed: false, web: 'ask' } });
});

it('고른 탭만 알리고, 「리소스 안 봄」이면 알린 탭 밖은 본체가 막는다', async () => {
  await chip(/^탭/).click();
  await panel().getByRole('list', { name: '고를 탭' }).getByRole('checkbox', { name: '메모.md' }).click();
  await app.page.screenshot({ path: 'out/e2e/context-tabs.png' });
  await app.page.keyboard.press('Escape');
  await chip('탭: 고른 탭 1개').waitFor();
  await choose(/^리소스/, /리소스 안 봄/);
  await chip('리소스: 리소스 안 봄').waitFor();
  await send('document.read {"uri":"메모.md"}');
  await replies().last().getByText(/맡긴 범위에 없는 문서입니다/).first().waitFor();
  await send('document.read {"uri":"보고.md"}');
  await until(async () => expect(await lastRequest()).toMatchObject({ activeDocument: null, openDocuments: ['보고.md'], scope: { uris: ['보고.md'], onlyListed: true } }));
  await chat().locator('.agent-message[data-role="user"]').last().getByLabel('그때 볼 것').getByText('고른 탭 1개 · 리소스 안 봄').waitFor();
  expect(await replies().last().getByText(/맡긴 범위에 없는/).count()).toBe(0);
  // 다시 작업 폴더 전체로 돌려 우선 참고 디렉토리를 고른다
  await chip(/^리소스/).click();
  await panel().getByRole('radio', { name: /작업 폴더 전체/ }).click();
  await panel().getByRole('textbox', { name: '더할 리소스' }).fill('자료');
  await panel().getByRole('list', { name: '찾은 리소스' }).getByRole('checkbox', { name: /자료/ }).first().click();
  await panel().getByRole('list', { name: '자료 하위 항목' }).getByRole('checkbox', { name: '조사.md' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/context-resources.png' });
  await app.page.keyboard.press('Escape');
  await chip('리소스: 리소스 1개').waitFor();
  await send('document.read {"uri":"자료/조사.md"}');
  await until(async () => expect(await lastRequest()).toMatchObject({ activeDocument: null, openDocuments: ['보고.md'], scope: { uris: [], onlyListed: false } }));
});

it('웹을 끄면 본체가 막는다', async () => {
  await choose(/^웹/, /웹 안 봄/);
  await chip('웹: 웹 안 봄').waitFor();
  await send('web.search {"queries":["시험"],"why":"시험"}');
  await replies().last().getByText(/웹을 볼 수 없습니다/).first().waitFor();
});

it('조각을 고정하면 대화 내내 걸린다', async () => {
  await app.page.getByRole('treeitem', { name: /메모/ }).dragTo(chat().locator('textarea.agent-input'));
  await chat().getByRole('button', { name: '메모.md 고정' }).click();
  await chip('리소스: 리소스 2개').waitFor();
  await chat().locator('.agent-composer').getByRole('list', { name: '붙인 것' }).waitFor({ state: 'detached' });
  await send('고정한 뒤');
  await replies().last().getByText('고정한 뒤').waitFor();
  expect((await lastRequest()).context.map(({ target }) => target.uri)).toEqual(['자료', '메모.md']);
});

it('새 대화는 마지막 값에서 시작하고, 바꿔도 앞 대화는 그대로다', async () => {
  await chat().getByRole('button', { name: '새 대화' }).first().click();
  await chip('리소스: 리소스 2개').waitFor();
  await choose(/^웹/, /웹도 봄/);
  await chip(/^리소스/).click();
  await panel().getByRole('button', { name: '처음 값으로' }).click();
  await app.page.keyboard.press('Escape');
  await chip('리소스: 작업 폴더 전체').waitFor();
  await send('둘째 대화');
  await replies().last().getByText('둘째 대화').waitFor();
  await chat().getByRole('button', { name: '대화 기록' }).click();
  await chat().getByText('처음 말').first().click();
  await chip('리소스: 리소스 2개').waitFor();
  await chip('웹: 웹 안 봄').waitFor();
});

it('앱에서 이름을 바꾸면 고른 것도 따라가고, 다시 켜도 남는다', async () => {
  await app.page.getByRole('treeitem', { name: /메모/ }).click();
  await app.page.getByRole('treeitem', { name: /메모/ }).press('F2');
  const name = app.page.getByRole('tree').getByRole('textbox');
  await name.fill('쪽지.md');
  await name.press('Enter');
  await app.page.getByRole('treeitem', { name: /쪽지/ }).waitFor();
  await chip(/^리소스/).click();
  await panel().getByRole('list', { name: '고른 리소스' }).getByText('쪽지.md').waitFor();
  await app.page.keyboard.press('Escape');
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await app.restart();
  await app.page.getByRole('treeitem', { name: /쪽지/ }).waitFor();
  if (!(await chat().isVisible())) await app.page.getByRole('button', { name: 'AI 채팅' }).click();
  await chat().getByRole('button', { name: '대화 기록' }).click();
  await chat().getByText('처음 말').first().click();
  await chip('리소스: 리소스 2개').waitFor();
  await app.page.screenshot({ path: 'out/e2e/context-bar.png' });
});

it('화면에서 난 오류가 없다', () => {
  expect(app.errors).toEqual([]);
});
