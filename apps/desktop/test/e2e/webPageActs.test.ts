import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, runScript, until, type RunningApp } from './app';

// 숨은 창에서 누르고, 묻고, 사람에게 넘기고, 보관한다. 사이트만 이 컴퓨터의 가짜다
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PAGE = `<!doctype html><html lang="ko"><head><title>겨울 기획전</title><link rel="stylesheet" href="/style.css"></head><body><h1>겨울 기획전</h1><img src="/pixel.png" alt="점">
<button id="menu" aria-expanded="false" onclick="document.querySelector('#list').hidden=false">메뉴</button><ul id="list" hidden><li>외투</li></ul>
<button id="delete" onclick="fetch('/deleted')">삭제</button><button id="pay" onclick="fetch('/paid')">결제하기</button>
<form method="post" action="/comment"><textarea id="text" name="text"></textarea><button id="send">올리기</button></form><a href="/guide.pdf">안내서</a></body></html>`;
const LOGIN = '<title>로그인</title><form method="post" action="/login"><input type="password" name="pw"><button>로그인</button></form>';

let app: RunningApp;
let server: Server;
let site = '';
const asked: string[] = [];
beforeAll(async () => {
  mkdirSync('out/e2e', { recursive: true });
  server = createServer(({ url = '/', method, headers }, response) => {
    asked.push(`${method} ${url}`);
    const send = (body: string | Buffer, type = 'text/html; charset=utf-8', status = 200, more = {}) => response.writeHead(status, { 'content-type': type, ...more }).end(body);
    if (url === '/robots.txt') return send('', 'text/plain', 404);
    if (url === '/style.css') return send('h1{color:rgb(0,85,255)}', 'text/css');
    if (url === '/pixel.png') return send(PIXEL, 'image/png');
    if (url === '/guide.pdf') return send('%PDF-1.4 guide', 'application/pdf');
    if (url === '/login') return method === 'POST' ? send('', 'text/html', 302, { location: '/mine', 'set-cookie': 'member=1; Path=/' }) : send(LOGIN);
    if (url === '/mine') return headers.cookie?.includes('member') ? send('<title>내 주문</title><h1>김하나 님의 주문</h1>') : send('', 'text/html', 302, { location: '/login' });
    if (url === '/comment') return send('<title>올렸습니다</title>');
    return send(PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  app = await launchApp({ '글.md': '# 글\n' }, { args: ['--agent-provider=scripted', `--web-origins=${site}`] });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(async () => {
  await app?.close();
  server?.closeAllConnections();
  server?.close();
});
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail') await app.page.screenshot({ path: 'out/e2e/failed-webPageActs.png' });
});

const web = (more = {}) => ({ scope: { uris: [], sourceIds: [], web: 'on' as const }, ...more });
const open = (path: string, more = {}) => `web.openPage ${JSON.stringify({ url: `${site}${path}`, ...more })}`;
const act = (given: object) => `web.actOnPage ${JSON.stringify({ pageId: '${1.page.pageId}', ...given })}`;
type Ask = { askId: string; kind: string; text: string; why: string; choices: { id: string }[] };
/** 새로 물어 온 것을 기다린다 */
const nextAsk = (taskId: string, seen: Set<string>) =>
  until(async () => {
    const { activities } = (await callHost(app.page, 'workbench.agent.getActivity', { taskId })) as { activities: { status: string; ask: Ask | null }[] };
    const found = activities.find(({ status, ask }) => status === 'asking' && ask && !seen.has(ask.askId))?.ask;
    expect(found).toBeTruthy();
    seen.add(found!.askId);
    return found!;
  });
const reply = ({ askId }: Ask, choice: string) => callHost(app.page, 'workbench.agent.answer', { answer: { askId, choiceIds: [choice], text: null, skipped: false } });

it('메뉴는 바로 누르고, 지우고 보내는 것은 「이번만」이면 다시 묻고, 결제는 하지 않는다', async () => {
  const run = await runScript(app.page, [
    open('/shop'),
    act({ action: 'click', selector: '#menu' }),
    act({ action: 'click', selector: '#delete' }),
    act({ action: 'click', selector: '#delete' }),
    act({ action: 'click', selector: '#pay' }),
    act({ action: 'type', selector: '#text', text: '잘 봤습니다' }),
    act({ action: 'click', selector: '#send' }),
  ], web());
  const seen = new Set<string>();
  const first = await nextAsk(run.taskId, seen);
  expect(first).toMatchObject({ kind: 'permission', text: expect.stringContaining('「삭제」 누르기') });
  expect(first.choices.map(({ id }) => id)).toEqual(['once', 'task', 'always', 'deny']);
  expect(asked).not.toContain('GET /deleted');
  await reply(first, 'once');
  await reply(await nextAsk(run.taskId, seen), 'deny');
  const typing = await nextAsk(run.taskId, seen);
  expect(typing.text).toContain('잘 봤습니다');
  await reply(typing, 'once');
  const sending = await nextAsk(run.taskId, seen);
  expect(sending.text).toContain('「올리기」 누르기');
  expect(asked).not.toContain('POST /comment');
  await reply(sending, 'once');
  const { activities } = await run.end();
  expect(activities.map(({ status, text }) => `${status} ${text}`)).toEqual([
    'done 웹 페이지 봄 · 겨울 기획전', 'done 누름 · 「메뉴」', 'done 누름 · 「삭제」', expect.stringMatching(/^blocked /), expect.stringMatching(/^blocked /), 'done 적음 · 「text」', 'done 누름 · 「올리기」 → 올렸습니다',
  ]);
  expect(activities[4]!.reason).toContain('결제나 주문은 사람이 합니다');
  expect(asked.filter((line) => /deleted|paid|POST/.test(line))).toEqual(['GET /deleted', 'POST /comment']);
});

it('「항상 허용」한 사이트는 다음 일에서도 묻지 않고 누른다. 결제는 그래도 막고, 내 계정으로 보는 화면은 묻고, 거두면 다시 묻는다', async () => {
  const count = () => asked.filter((line) => line === 'GET /deleted').length;
  const before = count();
  const press = [open('/shop'), act({ action: 'click', selector: '#delete' })];
  const run = await runScript(app.page, [...press, act({ action: 'click', selector: '#delete' }), act({ action: 'click', selector: '#pay' })], web());
  await reply(await nextAsk(run.taskId, new Set()), 'always');
  expect((await run.end()).activities.map(({ status }) => status)).toEqual(['done', 'done', 'done', 'blocked']);
  expect(count()).toBe(before + 2);
  expect((await (await runScript(app.page, press, web())).end()).activities.map(({ status }) => status)).toEqual(['done', 'done']);
  expect(count()).toBe(before + 3);
  expect(asked).not.toContain('GET /paid');

  // 사람이 넘겨받아 로그인했을 수 있는 화면은 허용한 사이트라도 누를 때마다 묻는다
  const mine = await runScript(app.page, [open('/shop'), `web.handOver ${JSON.stringify({ pageId: '${1.page.pageId}', why: '로그인' })}`, act({ action: 'type', selector: '#text', text: '내 이름으로' }), act({ action: 'click', selector: '#delete' })], web());
  await callHost(app.page, 'workbench.web.allow', { kind: 'type', site: new URL(site).host });
  const seen = new Set<string>();
  await reply(await nextAsk(mine.taskId, seen), 'open');
  await reply(await nextAsk(mine.taskId, seen), 'done');
  const typing = await nextAsk(mine.taskId, seen);
  expect(typing.text).toContain('내 이름으로');
  await reply(typing, 'deny');
  await callHost(app.page, 'workbench.web.revoke', { kind: 'type', site: new URL(site).host });
  const again = await nextAsk(mine.taskId, seen);
  expect(again.choices.map(({ id }) => id)).toEqual(['once', 'deny']);
  await reply(again, 'deny');
  await mine.end();
  expect(count()).toBe(before + 3);

  // 하고 있는 일에서도 거두면 바로 듣는다
  const last = await runScript(app.page, [...press, '!wait 1500', act({ action: 'click', selector: '#delete' })], web());
  await until(async () => expect(count()).toBe(before + 4));
  const { host } = new URL(site);
  expect(await callHost(app.page, 'workbench.web.grants', {})).toMatchObject({ grants: [{ kind: 'press', site: host }] });
  await callHost(app.page, 'workbench.web.revoke', { kind: 'press', site: host });
  await reply(await nextAsk(last.taskId, new Set()), 'deny');
  await last.end();
  expect(count()).toBe(before + 4);
  expect(await callHost(app.page, 'workbench.web.grants', {})).toEqual({ grants: [] });
});

it('로그인은 사람에게 넘기고, 돌려받아 이어서 본다', async () => {
  const run = await runScript(app.page, [open('/mine'), `web.handOver ${JSON.stringify({ url: `${site}/mine`, why: '주문 목록을 보려면 로그인해야 합니다' })}`, 'web.inspectPage {"pageId":"${2.page.pageId}"}'], web());
  const seen = new Set<string>();
  const first = await nextAsk(run.taskId, seen);
  expect(first).toMatchObject({ kind: 'question', why: expect.stringContaining('AI는 보지 못합니다') });
  await reply(first, 'open');
  const second = await nextAsk(run.taskId, seen);
  await app.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(({ webContents }) => webContents.getURL().endsWith('/login'))!.webContents.executeJavaScript(`document.querySelector('form').submit()`));
  await until(async () => expect(asked.at(-1)).toBe('GET /mine'));
  await reply(second, 'done');
  const { activities } = await run.end();
  expect(activities.map(({ status, text }) => `${status} ${text}`)).toEqual([expect.stringMatching(/^blocked /), 'done 사람이 하고 돌려줌 · 내 주문', expect.stringMatching(/^done 구조 읽음 · 내 주문/)]);
  // 전용 저장소에서 한 로그인은 일이 끝나면 지워진다
  const again = await (await runScript(app.page, [open('/mine')], web())).end();
  expect(again.activities[0]).toMatchObject({ status: 'blocked', reason: '로그인해야 볼 수 있는 페이지입니다' });
});

it('넘겨받지 않으면 닫고, 창은 남지 않는다', async () => {
  const windows = () => app.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  const before = await windows();
  const run = await runScript(app.page, [`web.handOver ${JSON.stringify({ url: `${site}/mine`, why: '로그인' })}`, '!wait 200'], web());
  const { askId } = await nextAsk(run.taskId, new Set());
  await callHost(app.page, 'workbench.agent.answer', { answer: { askId, choiceIds: [], text: null, skipped: true } });
  expect((await run.end()).activities[0]).toMatchObject({ status: 'blocked', reason: '사람이 넘겨받지 않았습니다' });
  await until(async () => expect(await windows()).toBe(before));
});

it('앱에 로그인해 둔 것으로는 사이트마다 허락받고 연다', async () => {
  await app.electron.evaluate(({ session }, url) => session.fromPartition('persist:web').cookies.set({ url, name: 'member', value: '1' }), site);
  const run = await runScript(app.page, [open('/mine', { signedIn: true })], web());
  const ask = await nextAsk(run.taskId, new Set());
  expect(ask).toMatchObject({ text: new URL(site).host, why: expect.stringContaining('내 계정') });
  expect(ask.choices.map(({ id }) => id)).not.toContain('always');
  await reply(ask, 'once');
  expect((await run.end()).activities[0]).toMatchObject({ status: 'done', text: '웹 페이지 봄 · 내 주문' });
  // 일이 끝나도 사용자의 로그인은 그대로다
  expect(await app.electron.evaluate(({ session }) => session.fromPartition('persist:web').cookies.get({ name: 'member' }).then((all) => all.length))).toBe(1);
});

it('PDF와 파일을 작업 폴더에 새로 둔다. 읽기만 허락했거나 폴더 밖이면 하지 않는다', async () => {
  const page = '"pageId":"${1.page.pageId}"';
  const run = await runScript(app.page, [open('/shop'), `web.savePdf {${page}}`, `web.saveFiles {${page}}`, `web.saveFiles {${page},"urls":["/guide.pdf","/shop"]}`, `web.savePdf {${page},"folder":"../밖"}`, `web.savePdf {${page},"folder":".git"}`], web({ permission: 'allow_edits' }));
  const { activities } = await run.end();
  expect(activities.map(({ status }) => status)).toEqual(['done', 'done', 'done', 'partial', 'blocked', 'blocked']);
  const scraps = join(app.vault, '스크랩');
  expect(readdirSync(scraps).toSorted()).toEqual(['guide.pdf', '겨울 기획전', '겨울 기획전.pdf']);
  expect(readFileSync(join(scraps, '겨울 기획전.pdf')).subarray(0, 5).toString()).toBe('%PDF-');
  const html = readFileSync(join(scraps, '겨울 기획전/index.html'), 'utf8');
  expect(html).toMatch(/href="files\/\d+-style\.css"/);
  for (const [, file] of html.matchAll(/(?:src|href)="(files\/[^"]+)"/g)) expect(existsSync(join(scraps, '겨울 기획전', file!))).toBe(true);
  await app.page.getByRole('treeitem', { name: /^스크랩/ }).waitFor();
  const readOnly = await (await runScript(app.page, [open('/shop'), `web.savePdf {${page}}`], web({ permission: 'read_only' }))).end();
  expect(readOnly.activities[1]).toMatchObject({ status: 'blocked' });
  expect(readdirSync(scraps)).toHaveLength(3);
});

it('대화에서 부탁하면 묻는 카드와 넘겨받는 카드가 보인다', async () => {
  const { page } = app;
  await page.getByRole('button', { name: 'AI 채팅' }).first().click();
  const chat = page.locator('.app-chat');
  await chat.getByRole('button', { name: '웹은 묻고' }).click();
  await page.getByRole('radio', { name: /웹도 봄/ }).or(page.getByRole('option', { name: /웹도 봄/ })).first().click();
  await page.keyboard.press('Escape');
  await chat.locator('textarea.agent-input').fill([open('/shop'), act({ action: 'click', selector: '#menu' }), act({ action: 'click', selector: '#delete' }), `web.handOver ${JSON.stringify({ url: `${site}/mine`, why: '주문 목록을 보려면 로그인해야 합니다' })}`].join('\n'));
  await chat.locator('textarea.agent-input').press('Enter');
  const card = chat.getByRole('alertdialog');
  await card.getByText('「삭제」 누르기').waitFor();
  await page.screenshot({ path: 'out/e2e/webPageActs-ask.png' });
  await card.getByRole('button', { name: '이번만' }).click();
  await chat.getByRole('button', { name: '창 열기' }).waitFor();
  await page.screenshot({ path: 'out/e2e/webPageActs-handOver.png' });
  await chat.getByRole('button', { name: '창 열기' }).click();
  await chat.getByRole('button', { name: '다 했어요' }).waitFor();
  await page.screenshot({ path: 'out/e2e/webPageActs-waiting.png' });
  await chat.getByRole('button', { name: '건너뛰기' }).click();
  await chat.getByRole('button', { name: /^(멈추기|중지|멈춤)/ }).waitFor({ state: 'detached' });
});
