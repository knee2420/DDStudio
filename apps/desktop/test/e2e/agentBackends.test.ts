import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, openTrace, until, type RunningApp } from './app';
import { startModelServer } from './fakeModelServer';

const KEY = 'sk-e2e-not-a-real-key';
let app: RunningApp;
let server: Awaited<ReturnType<typeof startModelServer>>;
beforeAll(async () => {
  server = await startModelServer(KEY);
  app = await launchApp({ '보고.md': '# 보고\n\n고객은 늘었다.\n\n매출은 1,240억이다.\n', 'AGENT.md': '숫자에는 단위를 붙인다\n' }, { args: ['--telemetry'] });
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
});
afterAll(async () => (await app?.close(), server?.close()));
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-backends.png' }))));

const chat = () => app.page.locator('.app-chat');
const replies = () => chat().locator('.agent-message[data-role="assistant"]');
const card = (name: string) => app.page.getByRole('region', { name, exact: true });
const openChat = async () => {
  const tab = app.page.getByRole('tab', { name: /AI 채팅/ });
  await ((await tab.count()) > 0 ? tab.click() : app.page.getByRole('button', { name: 'AI 채팅' }).click());
};
const openSettings = async () => {
  await openChat();
  await chat().getByRole('button', { name: /에이전트 연결/ }).click();
  await app.page.getByRole('menuitem', { name: /에이전트 설정/ }).click();
};
const send = async (text: string) => {
  await openChat();
  await chat().locator('textarea.agent-input').fill(text);
  await chat().locator('textarea.agent-input').press('Enter');
};
const lastTool = (messages: { role: string; content: string | null }[]) => JSON.parse(messages.findLast((message) => message.role === 'tool')!.content!) as { content: { snapshotId: string; blocks: { nodeId: string; text: string }[] } };

it('설정 탭: 비어 있으면 고를 수 없고, 틀린 키는 까닭을 알린다', async () => {
  await openSettings();
  const mine = card('다른 모델 서버');
  await mine.getByText(/없음/).first().waitFor();
  expect(await mine.getByRole('button', { name: '이것으로 쓰기' }).isDisabled()).toBe(true);
  await mine.getByLabel('주소').fill(server.url);
  await mine.getByLabel('주소').press('Enter');
  await mine.getByLabel(/API 키/).fill('sk-wrong');
  await mine.getByRole('button', { name: '키 저장' }).click();
  await mine.getByRole('button', { name: '키 지우기' }).waitFor();
  await mine.getByRole('button', { name: '이어지는지 확인하기' }).click();
  await mine.getByRole('alert').getByText(/키를 받아들이지 않았습니다/).waitFor();
});

it('맞는 키를 넣고 확인하면 모델이 나오고, 고르면 다음 일부터 쓴다', async () => {
  const mine = card('다른 모델 서버');
  await mine.getByLabel(/API 키/).fill(KEY);
  await mine.getByRole('button', { name: '키 저장' }).click();
  await until(async () => expect(await mine.getByLabel(/API 키/).inputValue()).toBe(''));
  await mine.getByRole('button', { name: '이어지는지 확인하기' }).click();
  await mine.getByText(/모델 2개/).waitFor();
  await mine.getByRole('combobox', { name: '모델' }).click();
  await app.page.getByRole('option', { name: 'large' }).click();
  await mine.getByRole('button', { name: '이것으로 쓰기' }).click();
  await mine.getByRole('button', { name: '쓰는 중' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/agent-settings.png' });
});

it('모델이 문서를 읽고 고치면 화면에 보인다', async () => {
  server.replies.push(
    { call: { name: 'document_inspectBlocks', input: () => ({ uri: '보고.md' }) } },
    { call: { name: 'document_applyBlocks', input: ({ messages }) => {
      const { snapshotId, blocks } = lastTool(messages).content;
      return { uri: '보고.md', snapshotId, batchId: 'b1', reason: '말을 맞춤', operations: [{ op: 'replaceText', nodeId: blocks.find((block) => block.text.includes('고객'))!.nodeId, find: '고객', replace: '사용자' }] };
    } } },
    { text: ['사용자로 ', '맞췄습니다'] },
  );
  await send('말을 맞춰 줘');
  await replies().getByText('사용자로 맞췄습니다').waitFor();
  await replies().getByText(/바꿈 · 승인 대기/).waitFor();
  const [first] = server.requests;
  expect(first!.model).toBe('large');
  expect(first!.messages[0]!.content).toContain('숫자에는 단위를 붙인다');
  expect(first!.tools!.map((tool) => tool.function.name)).toEqual(expect.arrayContaining(['document_read', 'agent_wait']));
  expect(first!.tools!.map((tool) => tool.function.name)).not.toContain('agent_finish');
  await app.page.screenshot({ path: 'out/e2e/agent-real-path.png' });
});

it('들여다보기: 서버가 받은 것이 그대로 보이고, 어긋난 것이 없다', async () => {
  const verdicts = await openTrace(app.page);
  expect(verdicts).toMatchObject({ 'pack.parts': 'ok', 'pack.recipe': 'ok', 'pack.mentions': 'ok', 'input.prompt': 'ok', 'input.tools': 'ok', 'react.run': 'ok', 'react.observe': 'ok', 'react.memory': 'ok', 'react.answer': 'ok' });
  // 가짜 모델은 고친 뒤 다시 읽지 않고 끝냈다
  expect(verdicts).toMatchObject({ 'loop.reread': 'warn', 'loop.finish': 'warn' });
  const trace = app.page.locator('.app-trace');
  await trace.getByRole('listitem', { name: '1바퀴' }).getByText(/보낸 원문/).click();
  const shown = JSON.parse((await trace.getByRole('listitem', { name: '1바퀴' }).locator('pre').textContent())!) as unknown;
  expect(shown).toEqual(server.requests[0]);
  await app.page.screenshot({ path: 'out/e2e/agent-trace-api.png' });
  await trace.getByText('점검', { exact: false }).first().scrollIntoViewIfNeeded();
  await app.page.screenshot({ path: 'out/e2e/agent-trace-checks.png' });
});

it('이어 물으면 앞 대화를 기억하고, 쓴 양과 남은 양이 설정에 쌓인다', async () => {
  server.replies.push({ text: ['앞에서 고쳤습니다'] });
  await send('무엇을 고쳤지?');
  await replies().getByText('앞에서 고쳤습니다').waitFor();
  const said = server.requests.at(-1)!.messages.map((message) => message.content);
  expect(said).toEqual(expect.arrayContaining([expect.stringContaining('말을 맞춰 줘'), '사용자로 맞췄습니다']));
  await openSettings();
  const mine = card('다른 모델 서버');
  await mine.getByText('45 / 60 번 남음').waitFor();
  await mine.getByText(/오늘: 모델 4번 · 보낸 400 · 받은 40 토큰 · 값을 모르는 모델/).waitFor();
});

it('쓰는 중에 멈추고, 서버가 거절하면 까닭을 보인다', async () => {
  server.replies.push({ text: Array.from({ length: 200 }, (_, index) => `${index} `), delayMs: 100 });
  await send('길게 써 줘');
  await replies().last().getByText(/0 1 2/).waitFor();
  await app.page.keyboard.press('Control+.');
  await replies().last().getByRole('button', { name: '이어 하기' }).waitFor();
  server.replies.push({ status: 401 });
  await send('다시');
  await replies().last().getByRole('alert').getByText(/키나 로그인/).waitFor();
});

it('답이 오기 전에 멈춘 부탁은 다음 부탁에 딸려 가지 않는다', async () => {
  const before = server.requests.length;
  server.replies.push({ text: ['늦은 답'], delayMs: 20_000 });
  await send('거둔 부탁');
  await until(() => expect(server.requests.length).toBe(before + 1));
  await app.page.keyboard.press('Control+.');
  await replies().last().getByRole('button', { name: '이어 하기' }).waitFor();
  server.replies.push({ text: ['새 답'] });
  await send('새 부탁');
  await replies().last().getByText('새 답').waitFor();
  const said = JSON.stringify(server.requests.at(-1)!.messages);
  expect(said).toContain('새 부탁');
  expect(said).toContain('길게 써 줘');
  expect(said).not.toContain('거둔 부탁');
});

it('에이전트에게 가기 전에 멈춘 일도 이력에 남는다', async () => {
  const request = { taskId: 'task_early', conversationId: 'chat', prompt: '일찍 멈춤', context: [], activeDocument: null, openDocuments: [], snapshotIds: [], claimId: null, allowed: [], scope: { uris: [], sourceIds: [], web: 'off' }, permission: 'ask', limits: { minutes: 60, rounds: 5, cost: null }, previousReview: [], resume: false };
  await callHost(app.page, 'workbench.agent.begin', { request });
  await callHost(app.page, 'workbench.agent.end', { taskId: 'task_early', how: 'stopped' });
  const verdicts = await openTrace(app.page, '일찍 멈춤');
  expect(Object.values(verdicts)).not.toContain('bad');
  const trace = app.page.locator('.app-trace');
  await trace.getByText(/일찍 멈춤/).first().waitFor();
  await trace.getByText(/에이전트에게 가기 전에 끝난 일입니다/).waitFor();
  await app.page.screenshot({ path: 'out/e2e/agent-trace-early.png' });
});

it('다시 켜도 고른 것과 키가 남아 있다', async () => {
  await app.restart();
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
  server.replies.push({ text: ['다시 켜도 됩니다'] });
  await send('되니?');
  await replies().last().getByText('다시 켜도 됩니다').waitFor();
});

it('ACP: 후보 리스트를 고르고, 연동한 프로그램에 맡기면 앱의 도구로 읽고 가진 도구는 사람에게 묻는다', async () => {
  await openSettings();
  const mine = card('내 구독 (ACP)');
  await mine.getByRole('button', { name: /Claude Code \(ACP\)/ }).click();
  await until(async () => expect(await mine.getByLabel('실행할 명령').inputValue()).toBe('claude-agent-acp'));
  await mine.getByLabel('실행할 명령').fill(`node "${resolve(import.meta.dirname, 'fakeAcpAgent.mjs')}"`);
  await mine.getByLabel('실행할 명령').press('Enter');
  await mine.getByRole('button', { name: '연동하기' }).click();
  await mine.getByText(/가짜 구독 1\.2/).waitFor();
  await mine.getByText('60% 남음').waitFor();
  await mine.getByRole('button', { name: '이것으로 쓰기' }).click();
  await mine.getByRole('button', { name: '쓰는 중' }).waitFor();
  // 채팅 입력창 아래 모델·추론 강도·사용량·권한 팝오버를 확인한다 (연동한 에이전트 이름으로 표시)
  await chat().getByRole('button', { name: /에이전트 연결:.*Medium/ }).click();
  await app.page.getByRole('menuitem', { name: /가짜 구독 1\.2/ }).hover();
  await app.page.getByRole('menuitem', { name: 'High' }).click();
  await chat().getByRole('button', { name: /에이전트 연결:.*High/ }).waitFor();
  await chat().getByRole('button', { name: /에이전트 연결:.*High/ }).click();
  await app.page.getByRole('menuitem', { name: /사용량 보기/ }).hover();
  await app.page.getByText('60% 남음').waitFor();
  await app.page.keyboard.press('Escape');
  await chat().getByRole('button', { name: /고칠 권한/ }).click();
  await app.page.getByRole('menuitem', { name: /승인받고 고치기.*기본 설정/ }).waitFor();
  await app.page.keyboard.press('Escape');
  await send('문서를 읽어 줘');
  const question = chat().getByRole('alertdialog');
  await question.getByText(/터미널/).waitFor();
  await question.getByRole('button', { name: '안 됨' }).click();
  await replies().last().getByText('문서를 읽었습니다. 터미널: no').waitFor();
  await openSettings();
  await mine.getByText(/1,200 \/ 200,000 토큰/).waitFor();
  await mine.getByText(/오늘: 모델 1번 · 보낸 100 · 받은 7 토큰/).waitFor();
  await app.page.screenshot({ path: 'out/e2e/agent-settings-acp.png' });
});

it('들여다보기: ACP로 오간 것도 모두 남고 어긋난 것이 없다', async () => {
  const verdicts = await openTrace(app.page, '문서를 읽어 줘');
  expect(Object.entries(verdicts).filter(([, verdict]) => verdict === 'bad')).toEqual([]);
  expect(verdicts).toMatchObject({ 'pack.parts': 'ok', 'input.prompt': 'ok', 'input.tools': 'ok', 'react.run': 'ok', 'react.observe': 'ok', 'react.answer': 'ok' });
  const trace = app.page.locator('.app-trace');
  for (const name of ['보낸 원문 · session/prompt', '돌아온 원문 · session/request_permission', '돌아온 원문 · tools/call document_read', '보낸 원문 · tools/call document_read']) await trace.getByText(name).first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/agent-trace-acp.png' });
});

it('ACP: 남은 양을 따로 둔 명령으로만 주는 프로그램은 그 명령으로 읽고, 일이 끝나면 새로 읽는다', async () => {
  const folder = join(dirname(app.vault), 'fake agy');
  mkdirSync(folder);
  copyFileSync(resolve(import.meta.dirname, 'fakeAcpAgent.mjs'), join(folder, 'fake.mjs'));
  writeFileSync(join(folder, 'agy.cmd'), '@node "%~dp0fake.mjs" %*\r\n');
  await openSettings();
  const mine = card('내 구독 (ACP)');
  await mine.getByLabel('실행할 명령').fill(`"${join(folder, 'agy.cmd')}" acp --no-quota`);
  await mine.getByLabel('실행할 명령').press('Enter');
  await mine.getByText('확인 전').waitFor();
  await mine.getByRole('button', { name: '연동하기' }).click();
  await mine.getByText('Gemini Models · 주간').waitFor();
  await mine.getByText('75% 남음').waitFor();
  await mine.getByText('96% 남음').waitFor();
  await mine.getByText('Claude and GPT models · 주간').waitFor();
  await mine.getByText('Gemini Models · 주간').scrollIntoViewIfNeeded();
  await app.page.screenshot({ path: 'out/e2e/agent-settings-usage.png' });
  await send('한 번 더 읽어 줘');
  await chat().getByRole('alertdialog').getByRole('button', { name: '안 됨' }).click();
  await replies().last().getByText('문서를 읽었습니다. 터미널: no').waitFor();
  await openSettings();
  await mine.getByText('70% 남음').waitFor();
});

it('키는 화면에도 파일에도 그대로 남지 않고, 기록에는 글이 없다', async () => {
  expect(await app.page.content()).not.toContain(KEY);
  await app.electron.close();
  const data = join(dirname(app.vault), 'data');
  const files = (folder: string): string[] => readdirSync(folder).map((name) => join(folder, name)).flatMap((path) => (statSync(path).isDirectory() ? files(path) : [path]));
  expect(files(data).filter((path) => readFileSync(path).includes(KEY))).toEqual([]);
  expect(readdirSync(join(data, 'agent-trace')).length).toBeGreaterThan(3);
  const log = join(data, 'telemetry', 'agent', 'records.jsonl');
  expect(existsSync(log)).toBe(true);
  const text = readFileSync(log, 'utf8');
  const runs = text.trim().split('\n').map((line) => JSON.parse(line) as { name: string; traceId: string; attributes: Record<string, unknown> });
  const early = runs.find(({ name, attributes }) => name === 'agent.run' && attributes['launched'] === false);
  expect(early?.attributes).toMatchObject({ how: 'stopped' });
  expect(runs.some(({ name, traceId }) => name === 'agent.prepare' && traceId === early!.traceId)).toBe(true);
  expect(runs.findLast(({ name }) => name === 'agent.model')?.attributes).toMatchObject({ backend: 'acp', input_tokens: 100, output_tokens: 5, reasoning_tokens: 2, cached_tokens: 30 });
  for (const name of ['agent.run', 'agent.prepare', 'agent.connect', 'agent.model', 'agent.tool.document.read']) expect(text).toContain(`"${name}"`);
  for (const said of ['보고', '사용자', '맞춰', KEY]) expect(text).not.toContain(said);
  expect(app.errors).toEqual([]);
});
