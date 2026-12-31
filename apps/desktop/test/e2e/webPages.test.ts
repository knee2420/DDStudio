import { mkdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, runScript, until, type RunningApp } from './app';
import { startModelServer } from './fakeModelServer';

// 웹은 이 컴퓨터의 가짜 사이트다. 숨은 창, 찍기, 저장, 화면에 보이기, 모델에게 보내기는 모두 진짜다
const KEY = 'sk-e2e-not-a-real-key';
const PAGE = `<!doctype html><html lang="ko"><head><title>겨울 기획전</title><style>
:root{--brand:#0055ff} body{margin:0;font:16px/24px Arial} header{padding:16px;background:var(--brand);color:#fff}
.list{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;padding:24px} .card{height:500px;border-radius:12px;background:#ffe08a;padding:16px}
@media (max-width:700px){.list{grid-template-columns:1fr}}</style></head><body><header><h1>겨울 기획전</h1></header>
<main class="list">${Array.from({ length: 6 }, (_, index) => `<article class="card"><h3>상품 ${index + 1}</h3></article>`).join('')}</main></body></html>`;

let app: RunningApp;
let model: Awaited<ReturnType<typeof startModelServer>>;
const servers: Server[] = [];
const asked: string[] = [];
async function serve(answer: (path: string) => [status: number, body: string, type?: string]): Promise<string> {
  const server = createServer(({ url = '/' }, response) => {
    asked.push(url);
    const [status, body, type = 'text/html; charset=utf-8'] = answer(url);
    response.writeHead(status, { 'content-type': type }).end(body);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
let site: string;
/** 앱이 안쪽 주소로 아는 서버 */
let inside: string;
beforeAll(async () => {
  mkdirSync('out/e2e', { recursive: true });
  site = await serve((path) => (path === '/robots.txt' ? [200, 'User-agent: *\nDisallow: /closed', 'text/plain'] : path === '/denied' ? [403, '<p>거절</p>'] : [200, PAGE]));
  inside = await serve(() => [200, '<title>개발 서버</title><h1>목업</h1>']);
  model = await startModelServer(KEY);
  app = await launchApp({ '글.md': '# 글\n' }, { args: ['--agent-provider=scripted', `--web-origins=${site}`] });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(async () => {
  await app?.close();
  model?.close();
  for (const server of servers) (server.closeAllConnections(), server.close());
});
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail') await app.page.screenshot({ path: 'out/e2e/failed-webPages.png' });
});

const web = (how: 'off' | 'ask' | 'on') => ({ scope: { uris: [], sourceIds: [], web: how } });
const hidden = () => app.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((window) => !window.isVisible()).length);
const open = (url: string, more = {}) => `web.openPage ${JSON.stringify({ url, ...more })}`;

it('묻지 않고 열어 찍고 읽으며, 끝나면 숨은 창을 닫는다', async () => {
  const before = await hidden();
  const run = await runScript(app.page, [
    open(`${site}/shop`),
    'web.capturePage {"pageId":"${1.page.pageId}","width":390,"screens":2}',
    'web.inspectPage {"pageId":"${1.page.pageId}","width":1280}',
    'web.readPageHtml {"pageId":"${1.page.pageId}","selector":"header"}',
    '!wait 300',
  ], web('on'));
  await until(async () => expect(await hidden()).toBe(before + 1));
  const { status, activities } = await run.end();
  expect(status).toBe('done');
  expect(activities.map(({ status: how, text }) => `${how} ${text}`)).toEqual([
    'done 웹 페이지 봄 · 겨울 기획전', 'done 화면 2장 봄 · 겨울 기획전 · 폭 390', expect.stringMatching(/^done 구조 읽음 · 겨울 기획전 · 덩어리 \d+, 부품 \d+$/), 'done HTML 읽음 · header',
  ]);
  await until(async () => expect(await hidden()).toBe(before));
});

it('막힌 곳은 막혔다고 하고, 웹을 끄면 쓰지 못한다', async () => {
  const blocked = await (await runScript(app.page, [open(`${site}/denied`), open(`${site}/closed`)], web('on'))).end();
  expect(blocked.activities.map(({ status, reason }) => [status, reason])).toEqual([['blocked', '사이트가 접근을 막았습니다 (403)'], ['blocked', expect.stringContaining('robots.txt')]]);
  expect(asked).not.toContain('/closed');
  const off = await (await runScript(app.page, [open(`${site}/shop`)], web('off'))).end();
  expect(off.activities[0]).toMatchObject({ status: 'blocked', reason: expect.stringContaining('웹을 볼 수 없습니다') });
});

it('안쪽 주소는 사람이 적어 주지 않았으면 묻는다', async () => {
  // 시험용 에이전트는 시킨 말이 곧 도구 호출이라, 주소를 나눠 적어 사람이 준 적 없게 한다
  const { port } = new URL(inside);
  const secret = `{"url":"http://127.0.0.1\\u003a${port}/"}`;
  const run = await runScript(app.page, [`web.openPage ${secret}`], web('on'));
  const { asks } = await until(async () => {
    const { activities } = (await callHost(app.page, 'workbench.agent.getActivity', { taskId: run.taskId })) as { activities: { status: string; ask: { askId: string; text: string } | null }[] };
    expect(activities[0]?.status).toBe('asking');
    return { asks: activities.map(({ ask }) => ask!) };
  });
  expect(asks[0]!.text).toBe(`127.0.0.1:${port}`);
  await callHost(app.page, 'workbench.agent.answer', { answer: { askId: asks[0]!.askId, choiceIds: ['deny'], text: null, skipped: false } });
  expect((await run.end()).activities[0]).toMatchObject({ status: 'blocked', reason: '사람이 허락하지 않았습니다' });
  // 사람이 적어 주었으면 그대로 연다
  const given = await (await runScript(app.page, [open(`${inside}/`)], web('on'))).end();
  expect(given.activities[0]).toMatchObject({ status: 'done', text: '웹 페이지 봄 · 개발 서버' });
});

it('무료 요금제에서는 맡길 수 없다', async () => {
  const free = await launchApp({ '글.md': '# 글\n' }, { plan: 'free', args: ['--agent-provider=scripted', `--web-origins=${site}`] });
  try {
    await expect(runScript(free.page, [open(`${site}/shop`)], web('on'))).rejects.toThrow('베이직부터');
    const { state } = (await callHost(free.page, 'workbench.entitlement.get', {})) as { state: { features: string[] } };
    expect(state.features).not.toContain('webAnalysis');
  } finally {
    await free.close();
  }
});

it('페이지를 보는 중에 앱의 창을 닫아도 숨은 창 때문에 앱이 남지 않는다', async () => {
  const other = await launchApp({ '글.md': '# 글\n' }, { args: ['--agent-provider=scripted', `--web-origins=${site}`] });
  await other.page.getByRole('treeitem', { name: /^글/ }).waitFor();
  const windows = () => other.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  const before = await windows();
  await runScript(other.page, [open(`${site}/shop`), '!wait 20000'], web('on'));
  await until(async () => expect(await windows()).toBe(before + 1));
  const ended = other.electron.waitForEvent('close', { timeout: 15_000 });
  await other.electron.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) if (window.webContents.getURL().includes('workbench')) window.destroy();
  }).catch(() => undefined);
  await ended;
  await other.close();
});

it('본 화면이 작업 줄에 보이고, 모델에게 그림으로 간다', async () => {
  const real = await launchApp({ '글.md': '# 글\n' }, { args: [`--web-origins=${site}`] });
  try {
    const { page } = real;
    const box = page.locator('.app-chat');
    await page.getByRole('button', { name: 'AI 채팅' }).click();
    await box.getByRole('button', { name: /에이전트 연결/ }).click();
    await page.getByRole('menuitem', { name: /에이전트 설정/ }).click();
    const server = page.getByRole('region', { name: '다른 모델 서버', exact: true });
    await server.getByLabel('주소').fill(model.url);
    await server.getByLabel('주소').press('Enter');
    await server.getByLabel(/API 키/).fill(KEY);
    await server.getByRole('button', { name: '키 저장' }).click();
    await until(async () => expect(await server.getByLabel(/API 키/).inputValue()).toBe(''));
    await server.getByRole('button', { name: '이어지는지 확인하기' }).click();
    await server.getByText(/모델 2개/).waitFor();
    await server.getByRole('combobox', { name: '모델' }).click();
    await page.getByRole('option', { name: 'large' }).click();
    await server.getByRole('button', { name: '이것으로 쓰기' }).click();
    await server.getByRole('button', { name: '쓰는 중' }).waitFor();

    const pageId = ({ messages }: { messages: { role: string; content: unknown }[] }) => (JSON.parse(String(messages.findLast(({ role }) => role === 'tool')!.content)) as { page: { pageId: string } }).page.pageId;
    model.replies.push(
      { call: { name: 'web_openPage', input: () => ({ url: `${site}/shop` }) } },
      { call: { name: 'web_capturePage', input: (request) => ({ pageId: pageId(request), width: 390, screens: 2 }) } },
      { text: ['파란 머리띠 아래에 노란 카드가 세 칸으로 놓였습니다'] },
    );
    await page.getByRole('tab', { name: /AI 채팅/ }).click();
    await box.locator('textarea.agent-input').fill(`${site}/shop 이 사이트 디자인을 분석해 줘`);
    await box.locator('textarea.agent-input').press('Enter');
    const allow = box.getByRole('button', { name: '이번만' });
    const answer = box.getByText('파란 머리띠 아래에');
    await allow.or(answer).first().waitFor();
    if (await allow.count()) await allow.click();
    await answer.waitFor();

    const sent = model.requests.at(-1)!.messages.flatMap(({ content }) => (Array.isArray(content) ? (content as { type: string; image_url?: { url: string } }[]) : []));
    const pictures = sent.filter(({ type }) => type === 'image_url');
    expect(pictures).toHaveLength(3);
    expect(pictures[0]!.image_url!.url).toMatch(/^data:image\/png;base64,iVBOR/);
    expect(model.requests[0]!.messages[0]!.content).toContain('구조·디자인·UX');
    const shots = page.locator('.app-activity-shot img');
    await until(async () => expect(await shots.count()).toBe(3));
    await page.screenshot({ path: 'out/e2e/webPages-chat.png' });
    await page.locator('.app-activity-shot').first().click();
    await page.screenshot({ path: 'out/e2e/webPages-large.png' });
  } catch (error) {
    await real.page.screenshot({ path: 'out/e2e/failed-webPages.png' });
    throw error;
  } finally {
    await real.close();
  }
});
