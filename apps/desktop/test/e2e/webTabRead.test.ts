import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

// 앱의 웹 탭에 띄워 둔 페이지를, 대화에서 부탁받은 에이전트가 읽는다. 페이지는 이 컴퓨터의 가짜 서버가 준다
let app: RunningApp;
let server: Server;
let base = '';
const asked: string[] = [];
const GOODS = Array.from({ length: 12 }, (_, index) => ({ name: `겨울 외투 ${index + 1}호`, price: `${(index + 3) * 1_300}원` }));
/** 소개 글 옆에 목록이 있고, 목록은 스크립트가 그린다. 로그인한 사람에게만 이름이 보인다 */
const SHOP = `<title>기획전</title><article><h1>기획전</h1>${'<p>이번 기획전은 겨울옷을 모았습니다. 오래 입을 수 있는 옷을 골랐고, 만든 사람의 이야기도 함께 실었습니다.</p>'.repeat(5)}</article>
<p id="who"></p><ul id="goods"></ul><button onclick="document.getElementById('more').textContent='눌러야 나오는 안내입니다'">더 보기</button><p id="more"></p>
<div id="box"></div><iframe src="/inner" width="300" height="100"></iframe><canvas width="200" height="100"></canvas><input type="password" value="비밀값1234">
<script>
document.getElementById('who').textContent = document.cookie.includes('member') ? '회원 김하나 님의 장바구니' : '로그인하세요';
document.getElementById('goods').innerHTML = ${JSON.stringify(GOODS)}.map(({ name, price }) => '<li><b>' + name + '</b><div>' + price + '</div></li>').join('');
document.getElementById('box').attachShadow({ mode: 'open' }).innerHTML = '<p>부품 안에 그린 글입니다</p>';
</script>`;
beforeAll(async () => {
  server = createServer(({ url }, response) => {
    asked.push(url!);
    const pages: Record<string, string> = { '/shop': SHOP, '/inner': '<p>끼워 넣은 칸의 글입니다</p>', '/denied': '<title>Access Denied</title><h1>접근 권한이 없습니다</h1>' };
    if (url === '/denied') response.statusCode = 403;
    response.setHeader('content-type', 'text/html; charset=utf-8').end(pages[url!.split('?')[0]!] ?? '<title>다른 쪽</title><p>다른 쪽입니다</p>');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  app = await launchApp({ '글.md': `# 글\n\n[기획전](${base}/shop?key=secret)을 본다.\n` }, { args: ['--agent-provider=scripted'] });
  await app.electron.evaluate(({ session }, url) => session.fromPartition('persist:web').cookies.set({ url, name: 'member', value: '1' }), base);
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await app.page.locator('.app-block-editor:visible a', { hasText: '기획전' }).click({ modifiers: ['Control'] });
  await app.page.getByRole('button', { name: '앱에서 보기' }).click();
  await app.page.getByRole('tab', { name: '기획전' }).waitFor();
  await app.page.getByRole('button', { name: 'AI 채팅' }).first().click();
});
afterAll(async () => {
  await app?.close();
  server?.close();
});
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-webTabRead.png' });
  console.error(app.errors.join('\n').slice(0, 3000), asked);
});
const chat = () => app.page.locator('.app-chat');
const card = () => chat().getByRole('alertdialog');
const send = async (...lines: string[]) => {
  await chat().locator('textarea.agent-input').fill(lines.join('\n'));
  await chat().locator('textarea.agent-input').press('Enter');
};
const idle = () => chat().getByRole('button', { name: /^(멈추기|중지|멈춤)/ }).waitFor({ state: 'detached' });
const inPage = (script: string) => app.electron.evaluate(({ webContents }, code) => webContents.getAllWebContents().find((each) => each.getType() === 'webview')!.executeJavaScript(code) as Promise<unknown>, script);
const sources = async () => ((await callHost(app.page, 'workbench.source.list', {})) as { sources: { sourceId: string; title: string }[] }).sources;
let tabId = '';
const readTab = () => send(`web.readTab ${JSON.stringify({ tabId })}`, '끝');

it('대화를 보내면 열어 둔 웹 탭의 제목과 주소만 함께 간다. 주소의 ? 뒤는 가지 않는다', async () => {
  await send('들었습니다');
  await chat().locator('.agent-message[data-role="assistant"]').getByText('들었습니다').waitFor();
  await idle();
  const { conversations } = (await callHost(app.page, 'workbench.conversation.list', {})) as { conversations: { conversationId: string }[] };
  const { messages } = (await callHost(app.page, 'workbench.conversation.load', { conversationId: conversations[0]!.conversationId })) as { messages: { taskId: string | null }[] };
  const { run } = (await callHost(app.page, 'workbench.agent.getRun', { taskId: messages.find((each) => each.taskId)!.taskId })) as { run: { request: { openPages: { tabId: string; title: string; address: string; shown: boolean }[] } } };
  const pages = run.request.openPages;
  expect(pages).toEqual([{ tabId: expect.any(String), title: '기획전', address: `${base}/shop`, shown: true }]);
  tabId = pages[0]!.tabId;
});

it('안 된다고 하면 읽지 않는다', async () => {
  await readTab();
  await card().getByText(`${base}/shop`).waitFor();
  expect(await card().getByRole('button', { name: '항상 허용' }).count()).toBe(0);
  await app.page.screenshot({ path: 'out/e2e/webTabRead-ask.png' });
  await card().getByRole('button', { name: '안 됨' }).click();
  await chat().getByText(/web\.readTab 안 됨 \(denied\)/).waitFor();
  await idle();
  expect(await sources()).toEqual([]);
});

it('허락하면 로그인한 화면, 스크립트가 그린 목록, 눌러서 나온 글까지 읽고 사이트에는 다시 묻지 않는다', async () => {
  await inPage(`document.querySelector('button').click()`);
  const before = asked.length;
  await readTab();
  await card().getByRole('button', { name: '이번만' }).click();
  await chat().getByText(/웹 탭 읽음 · 기획전/).first().waitFor();
  await idle();
  expect(asked.length).toBe(before);
  const [source] = await sources();
  const { pieces } = (await callHost(app.page, 'workbench.source.read', { sourceId: source!.sourceId })) as { pieces: { text: string }[] };
  const text = pieces.map((piece) => piece.text).join('\n');
  const wanted = ['겨울옷을 모았습니다', '회원 김하나 님의 장바구니', '눌러야 나오는 안내입니다', '부품 안에 그린 글입니다', '끼워 넣은 칸의 글입니다', '그림으로 그린 칸 1개', ...GOODS.flatMap(({ name, price }) => [name, price])];
  expect(wanted.filter((each) => !text.includes(each))).toEqual([]);
  expect(text).not.toContain('비밀값1234');
  await app.page.screenshot({ path: 'out/e2e/webTabRead-done.png' });
});

it('묻는 사이에 다른 쪽으로 옮겨 가면 읽지 않는다', async () => {
  await readTab();
  await card().getByRole('button', { name: '이번만' }).waitFor();
  await inPage(`location.href = '/other'`);
  await app.page.getByRole('tab', { name: '다른 쪽' }).waitFor();
  await card().getByRole('button', { name: '이번만' }).click();
  await chat().getByText(/web\.readTab 안 됨 \(conflict\)/).waitFor();
  await idle();
  expect(await sources()).toHaveLength(1);
});

it('거절 안내가 떠 있으면 그 안내를 읽어 온 것이다. 아예 열리지 않아도 화면에 뜬 말을 읽는다', async () => {
  const address = app.page.locator('.app-web').getByRole('textbox', { name: '주소' });
  const readShown = async () => {
    const before = (await sources()).map(({ sourceId }) => sourceId);
    await readTab();
    await card().getByRole('button', { name: '이번만' }).click();
    const isNew = ({ sourceId }: { sourceId: string }) => !before.includes(sourceId);
    await until(async () => expect((await sources()).filter(isNew)).toHaveLength(1));
    await idle();
    const { pieces } = (await callHost(app.page, 'workbench.source.read', { sourceId: (await sources()).find(isNew)!.sourceId })) as { pieces: { text: string }[] };
    return pieces.map(({ text }) => text).join('\n');
  };
  await address.fill(`${base}/denied`);
  await address.press('Enter');
  await app.page.getByRole('tab', { name: 'Access Denied' }).waitFor();
  expect(await readShown()).toContain('접근 권한이 없습니다');
  await address.fill('http://127.0.0.1:9/');
  await address.press('Enter');
  await app.page.getByText(/페이지를 열지 못했습니다/).waitFor();
  expect(await readShown()).toContain('페이지를 열지 못했습니다');
  await app.page.screenshot({ path: 'out/e2e/webTabRead-denied.png' });
});

it('알려 주지 않은 탭은 읽지 못한다', async () => {
  await send('web.readTab {"tabId":"없는 탭"}');
  await chat().getByText('사람이 알려 준 웹 탭이 아닙니다').first().waitFor();
  await idle();
  expect(app.errors).toEqual([]);
});
