import { mkdirSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, runScript, until, type RunningApp } from './app';

// 모델만 흉내 낸다. 줄 세우기, agent 본체, 저장, 화면은 모두 진짜다
let app: RunningApp;
beforeAll(async () => {
  mkdirSync('out/e2e', { recursive: true });
  app = await launchApp({ '글.md': '# 글\n\n고객은 왕이다.\n' }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-agentRuns.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});
const shot = (name: string) => app.page.screenshot({ path: `out/e2e/agentRuns-${name}.png` });
const chat = () => app.page.locator('.app-chat');
const list = () => app.page.locator('.app-tasks');
const group = (name: string) => list().getByRole('region', { name, exact: true });
const rows = (name: string) => group(name).getByRole('article').count();
const showList = async () => {
  await app.page.getByRole('treeitem').or(list()).first().waitFor();
  if (!(await list().isVisible())) await app.page.getByRole('button', { name: /^작업(?! 폴더)/ }).first().click();
  await list().waitFor();
};
const openChat = async () => {
  await app.page.getByRole('button', { name: 'AI 채팅' }).or(chat()).first().waitFor();
  if (!(await chat().isVisible())) await app.page.getByRole('button', { name: 'AI 채팅' }).first().click();
};
const send = async (...lines: string[]) => {
  await chat().locator('textarea.agent-input').fill(lines.join('\n'));
  await chat().locator('textarea.agent-input').press('Enter');
};

it('대화에서 시킨 일이 작업 칸에 보이고, 거기서 멈추면 대화도 멈춘다', async () => {
  await openChat();
  await showList();
  await send('긴 일을 시작합니다', '!wait 60000', '여기까지 오면 안 됩니다');
  const row = group('하는 중').getByRole('article').filter({ hasText: '긴 일을 시작합니다' });
  await row.getByText('대화', { exact: true }).waitFor();
  await shot('running');
  await row.getByRole('button', { name: /멈추기$/ }).click();
  await group('끝남').getByRole('article').filter({ hasText: '긴 일을 시작합니다' }).getByText('멈춤', { exact: true }).waitFor();
  await chat().getByRole('button', { name: /^(멈추기|중지|멈춤)/ }).waitFor({ state: 'detached' });
  // 왜 끝났는지가 줄에 보이고, 거기서 대화로 간다
  const stopped = group('끝남').getByRole('article').filter({ hasText: '긴 일을 시작합니다' });
  await stopped.getByText('도중에 멈췄습니다').waitFor();
  await stopped.getByRole('button', { name: '대화 열기' }).waitFor();
  await stopped.getByText('새로 끝남').waitFor();
  await stopped.getByRole('button', { name: '대화 열기' }).click();
  await stopped.getByText('새로 끝남').waitFor({ state: 'detached' });
  const reply = await chat().locator('.agent-message[data-role="assistant"]').last().innerText();
  expect(reply).toContain('멈췄습니다');
  expect(reply).not.toContain('여기까지 오면 안 됩니다');
  await shot('stopped');
});

it('대화에서 묻고 있으면 확인 필요로 보이고, 답하면 이어 간다', async () => {
  await send('!limit 더 할까요?', '이어서 끝냄');
  await group('확인 필요').getByText('더 할까요?', { exact: true }).waitFor();
  await shot('asking');
  await chat().getByRole('alertdialog').getByRole('button', { name: '더 하기' }).click();
  await chat().getByText('이어서 끝냄', { exact: true }).last().waitFor();
  await group('확인 필요').waitFor({ state: 'detached' });
  // 답의 첫 줄이 줄에 보인다
  await group('끝남').locator('.app-task-note').getByText('한도의 답').waitFor();
  await shot('answered');
});

it('여섯을 함께 시키면 넷이 돌고 둘은 차례를 기다렸다가, 모두 끝난다', async () => {
  const before = await rows('끝남');
  const runs = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => runScript(app.page, [`일 ${n}`, '!wait 2500', 'files.find {"how":"text","query":"고객"}'], { conversationId: `chat_${n}` })));
  await until(async () => expect([await rows('하는 중'), await rows('기다림')]).toEqual([4, 2]));
  await shot('queue');
  const ended = await Promise.all(runs.map((run) => run.end()));
  expect(ended.map(({ status, activities }) => [status, activities.length])).toEqual(runs.map(() => ['done', 1]));
  await until(async () => expect(await rows('끝남')).toBe(before + 6));
  await group('하는 중').waitFor({ state: 'detached' });
});

it('보조가 맡긴 일 아래에 보이고, 자세히 보면 저마다의 형편이 나온다', async () => {
  const spawn = (name: string) => `agent.spawn ${JSON.stringify({ name, brief: { goal: `${name}의 몫을 읽는다`, look: [], doneWhen: '읽으면', returns: '한 줄', known: [], limits: { minutes: 5, rounds: 1 } } })}`;
  const run = await runScript(app.page, [spawn('조사'), spawn('검토'), '@조사 document.read {"uri":"글.md"}', 'agent.finish {"agentId":"${1.agent.agentId}","status":"done","summary":"왕이라고 적혀 있다"}', '!wait 3000']);
  const row = group('하는 중').getByRole('article');
  await row.getByText('대화 · 1/2').waitFor();
  await row.getByRole('button').first().click();
  const tab = app.page.locator('.app-task-tab');
  await tab.getByRole('region', { name: '조사 · 조사의 몫을 읽는다' }).getByText('왕이라고 적혀 있다').waitFor();
  await tab.getByRole('region', { name: '검토 · 검토의 몫을 읽는다' }).getByText('하는 중').first().waitFor();
  await shot('helpers');
  expect((await run.end()).status).toBe('done');
  await group('하는 중').waitFor({ state: 'detached' });
});

it('화면이 끝을 알리지 못해도 자리가 돌아온다', async () => {
  const taskId = 'task_lost';
  const request = {
    taskId, conversationId: 'chat', prompt: '창이 새로 열림', context: [], activeDocument: null, openDocuments: [], snapshotIds: [], claimId: null, allowed: [],
    scope: { uris: [], sourceIds: [], web: 'off' }, permission: 'ask', limits: { minutes: 60, rounds: 5, cost: null }, previousReview: [], resume: false,
  };
  await callHost(app.page, 'workbench.agent.begin', { request });
  await callHost(app.page, 'agent.invoke', { request }, 'agent');
  await group('끝남').getByRole('article').filter({ hasText: '창이 새로 열림' }).waitFor();
  const { seats } = (await callHost(app.page, 'workbench.background.list', {})) as { seats: { name: string; running: number }[] };
  expect(seats.find(({ name }) => name === 'model')).toMatchObject({ running: 0 });
});

it('도는 도중에 앱을 껐다 켜면 끊김으로 남고, 새로 시킨 일은 돈다', async () => {
  await runScript(app.page, ['끊길 일', '!wait 60000']);
  await group('하는 중').getByText('끊길 일').waitFor();
  await app.restart();
  await showList();
  await group('끝남').getByRole('article').filter({ hasText: '끊길 일' }).getByText('끊김').waitFor();
  await openChat();
  await send('다시 켠 뒤의 일');
  await group('끝남').getByRole('article').filter({ hasText: '다시 켠 뒤의 일' }).waitFor();
  await group('끝남').getByText('하던 도중 앱이 꺼졌습니다', { exact: false }).waitFor();
  await shot('restarted');
  expect(app.errors).toEqual([]);
});
