import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import type { ActTarget, PageAct } from '../src/core/viewer';
import { launchElectronWeb, type ElectronHost } from '../src/testkit/electron/launch';

const { signal } = new AbortController();
const OUT = join(import.meta.dirname, '../.vitest/viewer');
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PAGE = `<!doctype html><html lang="ko"><head><title>누르기</title><link rel="stylesheet" href="/style.css"><style>.inline{background:url(/pixel.png)}</style></head><body>
<p id="log"></p><img src="/pixel.png" alt="점" onerror="log('x')">
<button id="menu" aria-expanded="false" onclick="log('메뉴 열림 ' + event.isTrusted)">메뉴</button>
<button id="more" onclick="log('더 보임')">더 보기</button>
<button id="delete" onclick="log('지움')">삭제</button>
<button id="pay" onclick="log('결제됨')">결제하기</button>
<button id="odd" onclick="log('모름 눌림')">별똥별</button>
<button id="sneak" onclick="document.querySelector('#comment').submit()">더 보기</button>
<button id="copy" onclick="log('복사 ' + document.execCommand('copy'))">열기</button>
<button id="gone" onclick="log('바뀐 것')">저장</button>
<div style="position:relative"><button id="under">메뉴</button><div style="position:absolute;inset:0;background:#fff">쿠키 안내</div></div>
<a id="new" href="/next" target="_blank">새 창으로 보기</a><a id="out" href="/logout">로그아웃</a>
<form role="search" action="/find"><input id="q" name="q"><button>찾기</button></form>
<form id="comment" method="post" action="/comment"><textarea id="text" name="text">앞의 글</textarea><button id="send">올리기</button></form>
<form id="login" method="post" action="/login"><input name="id" id="user"><input id="pw" type="password" name="pw"><button id="enter">로그인</button></form>
<select id="kind" onchange="log('고름 ' + this.value)"><option value="a">가</option><option value="b">나</option></select><input id="day" type="date" onchange="log(this.value)"><input id="file" type="file">
<a href="/guide.pdf">안내서</a><script>function log(text){document.querySelector('#log').textContent = text} window.secret = '스크립트';</script></body></html>`;

let server: Server;
let site: string;
let host: ElectronHost;
const asked: string[] = [];
let approvals: ActTarget[] = [];
let answer: () => Promise<void> = async () => undefined;
beforeAll(async () => {
  mkdirSync(OUT, { recursive: true });
  server = createServer(({ url = '/', method, headers }, response) => {
    asked.push(`${method} ${url}`);
    const { pathname } = new URL(url, 'http://x');
    const send = (body: string | Buffer, type = 'text/html; charset=utf-8', status = 200, more = {}) => response.writeHead(status, { 'content-type': type, ...more }).end(body);
    if (pathname === '/style.css') return send('@import "more.css"; body{color:rgb(1,2,3)} h1{background:url("./pixel.png")}', 'text/css');
    if (pathname === '/more.css') return send('p{color:green}', 'text/css');
    if (pathname === '/pixel.png') return send(PIXEL, 'image/png');
    if (pathname === '/guide.pdf') return send('%PDF-1.4 guide', 'application/pdf');
    if (pathname === '/setup.exe') return send('MZ', 'application/octet-stream');
    if (pathname === '/login' && method === 'POST') return send('', 'text/html', 302, { location: '/mine', 'set-cookie': 'member=1; Path=/' });
    if (pathname === '/login') return send('<title>로그인</title><form method="post" action="/login"><input id="pw" type="password" name="pw"><button>로그인</button></form>');
    if (pathname === '/mine') return headers.cookie?.includes('member') ? send('<title>내 자리</title><h1>김하나 님</h1><input type="checkbox" id="alarm"><button id="menu2">더 보기</button>') : send('', 'text/html', 302, { location: '/login' });
    if (pathname === '/act') return send(PAGE);
    if (pathname === '/nothing.png') return send('', 'text/html', 404);
    return send(`<title>${pathname}</title><h1>${method} ${pathname}</h1>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  host = await launchElectronWeb({ trust: [site] });
}, 60_000);
afterAll(async () => {
  await host?.close();
  server?.close();
});
afterEach(async () => {
  approvals = [];
  answer = async () => undefined;
  await host.viewer.closeAll();
});
const open = async (path = '/act') => (await host.viewer.open(`${site}${path}`, { signal })).pageId;
const act = (pageId: string, given: PageAct) => host.viewer.act(pageId, given, { signal, async approve(target) { approvals.push(target); await answer(); } });
const click = (pageId: string, selector: string) => act(pageId, { kind: 'click', selector });
const log = async (pageId: string) => /<p id="log">(.*)<\/p>/.exec((await host.viewer.html(pageId, { signal, selector: '#log' })).html)?.[1];

it('메뉴와 링크는 묻지 않고 진짜 마우스처럼 누른다', async () => {
  const pageId = await open();
  expect(await click(pageId, '#menu')).toMatchObject({ moved: false, target: { risk: 'free', name: '메뉴' } });
  expect(await log(pageId)).toBe('메뉴 열림 true');
  await click(pageId, '#more');
  expect(await log(pageId)).toBe('더 보임');
  await act(pageId, { kind: 'select', selector: '#kind', text: '나' });
  expect(await log(pageId)).toBe('고름 b');
  await expect(act(pageId, { kind: 'select', selector: '#kind', text: '다' })).rejects.toThrow('있는 것: 가, 나');
  expect(await click(pageId, '#new')).toMatchObject({ moved: true, page: { title: '/next' } });
  expect(await act(pageId, { kind: 'back' })).toMatchObject({ page: { title: '누르기' } });
  await act(pageId, { kind: 'type', selector: '#q', text: '겨울 외투' });
  expect(await act(pageId, { kind: 'press', key: 'Enter' })).toMatchObject({ moved: true, page: { title: '/find' } });
  expect(decodeURIComponent(asked.at(-1)!)).toContain('q=겨울+외투');
  expect(approvals).toEqual([]);
  expect(await host.windows()).toEqual([{ visible: false, focused: false }]);
});

it('바꾸거나 보내는 것은 할 때마다 묻고, 안 된다고 하면 하지 않는다', async () => {
  const pageId = await open();
  await click(pageId, '#delete');
  await click(pageId, '#delete');
  expect(approvals.map(({ risk, name }) => [risk, name])).toEqual([['ask', '삭제'], ['ask', '삭제']]);
  await click(pageId, '#odd');
  expect(approvals.at(-1)).toMatchObject({ risk: 'ask', name: '별똥별' });
  answer = () => Promise.reject(new Error('안 됨'));
  await expect(act(pageId, { kind: 'goto', url: '/logout' })).rejects.toThrow('안 된다고 했습니다');
  for (const selector of ['#gone', '#send', '#out']) await expect(click(pageId, selector)).rejects.toThrow('안 된다고 했습니다');
  await expect(act(pageId, { kind: 'type', selector: '#text', text: '새 글' })).rejects.toThrow('안 된다고 했습니다');
  expect(approvals.at(-1)).toMatchObject({ risk: 'type' });
  expect(asked.filter((line) => /POST|logout/.test(line))).toEqual([]);
  expect(await log(pageId)).toBe('모름 눌림');

  answer = async () => undefined;
  await act(pageId, { kind: 'type', selector: '#text', text: '새 글' });
  expect(await host.inWindow(`${site}/act`, `document.querySelector('#text').value`)).toBe('새 글');
  answer = async () => void (await host.inWindow(`${site}/act`, `document.querySelector('#gone').textContent = '모두 삭제'`));
  await expect(click(pageId, '#gone')).rejects.toThrow('묻는 사이에');
  answer = async () => undefined;
  expect(await click(pageId, '#send')).toMatchObject({ moved: true });
  expect(asked.at(-1)).toBe('POST /comment');
});

it('결제, 로그인, 비밀번호, 파일은 하지 않고, 이름을 속여 보내는 것도 막는다', async () => {
  const pageId = await open();
  for (const selector of ['#pay', '#enter', '#file', '#kind']) await expect(click(pageId, selector)).rejects.toMatchObject({ code: 'action_denied' });
  await expect(act(pageId, { kind: 'type', selector: '#pw', text: '1234' })).rejects.toMatchObject({ code: 'action_denied' });
  await expect(act(pageId, { kind: 'press', key: 'Enter', selector: '#user' })).rejects.toMatchObject({ code: 'action_denied' });
  asked.length = 0;
  await expect(click(pageId, '#sneak')).rejects.toMatchObject({ code: 'action_denied' });
  expect(asked.filter((line) => line.startsWith('POST'))).toEqual([]);
  await expect(click(pageId, '#under')).rejects.toThrow('가려져 있습니다: 쿠키 안내');
  await expect(click(pageId, '#none')).rejects.toMatchObject({ code: 'not_found' });
  await click(pageId, '#copy');
  expect(await log(pageId)).toBe('복사 false');
  expect(approvals).toEqual([]);
});

it('사람에게 넘겼다가 돌려받아 로그인한 자리를 이어서 본다. 다 닫으면 그 로그인도 지운다', async () => {
  await expect(open('/mine')).rejects.toMatchObject({ code: 'needs_login' });
  const { pageId } = await host.viewer.open(`${site}/mine`, { signal, forHuman: true });
  await host.viewer.handOver(pageId);
  expect((await host.windows())[0]).toMatchObject({ visible: true });
  await expect(host.viewer.shoot(pageId, { signal })).rejects.toMatchObject({ code: 'action_denied' });
  await host.inWindow(`${site}/login`, `document.querySelector('form').submit()`);
  await expect.poll(() => asked.at(-1)).toBe('GET /mine');
  expect(await host.viewer.takeBack(pageId, { signal })).toMatchObject({ title: '내 자리', width: 1280 });
  expect((await host.windows())[0]).toMatchObject({ visible: false });
  const { shots: [shot] } = await host.viewer.shoot(pageId, { signal });
  writeFileSync(join(OUT, 'taken-back.png'), shot!.bytes);
  await click(pageId, '#alarm');
  expect(approvals).toMatchObject([{ risk: 'ask' }]);
  await host.viewer.closeAll();
  await expect(open('/mine')).rejects.toMatchObject({ code: 'needs_login' });
});

it('허락받으면 사용자가 로그인해 둔 저장소로 연다', async () => {
  const mine = () => host.viewer.open(`${site}/mine`, { signal, signedIn: true });
  await expect(mine()).rejects.toMatchObject({ code: 'needs_login' });
  // 사람이 넘겨받아 로그인하면 그 저장소에 남는다
  const { pageId } = await host.viewer.open(`${site}/mine`, { signal, signedIn: true, forHuman: true });
  await host.viewer.handOver(pageId);
  await host.inWindow(`${site}/login`, `document.querySelector('form').submit()`);
  await expect.poll(() => asked.at(-1)).toBe('GET /mine');
  await host.viewer.takeBack(pageId, { signal });
  await host.viewer.closeAll();
  expect(await mine()).toMatchObject({ title: '내 자리' });
  await expect(open('/mine')).rejects.toMatchObject({ code: 'needs_login' });
  await expect(host.viewer.open('https://www.paypal.com/', { signal, signedIn: true })).rejects.toMatchObject({ code: 'action_denied' });
  await host.signOut();
});

it('PDF로 만들고, 지금 모습을 인터넷 없이 열리는 묶음으로 받는다', async () => {
  const pageId = await open();
  const { bytes } = await host.viewer.pdf(pageId, { signal });
  writeFileSync(join(OUT, 'page.pdf'), bytes);
  expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-');
  await act(pageId, { kind: 'click', selector: '#menu' });
  const { files, failed } = await host.viewer.files(pageId, { signal });
  expect(failed).toEqual([]);
  const textOf = (name: string) => new TextDecoder().decode(files.find(({ path }) => path.endsWith(name))!.bytes);
  const html = textOf('index.html');
  expect(html).toContain('메뉴 열림');
  expect(html).not.toMatch(/<script|onclick|onerror|saved-file|스크립트/);
  expect(html).toMatch(/src="files\/\d+-pixel\.png"/);
  expect(textOf('-style.css')).toMatch(/@import "\d+-more\.css".*url\("\d+-pixel\.png"\)/s);
  expect(files.filter(({ path }) => path.endsWith('pixel.png'))).toHaveLength(1);
  const got = await host.viewer.files(pageId, { signal, urls: ['/guide.pdf', '/setup.exe', '/nothing.png'] });
  expect(got.files.map(({ path }) => path)).toEqual(['guide.pdf']);
  expect(got.failed.map(({ url }) => new URL(url).pathname)).toEqual(['/setup.exe', '/nothing.png']);
});

it('일을 멈추지 않고 옆에서 지금 모습과 손대는 곳을 본다', async () => {
  const pageId = await open();
  const seen = await host.viewer.peek(pageId, { imageWidth: 640 });
  expect(seen).toMatchObject({ pageId, title: '누르기', url: `${site}/act`, held: false, touch: null });
  // jpeg의 첫 두 바이트
  expect([...seen!.image!.slice(0, 2)]).toEqual([0xff, 0xd8]);
  expect((await host.viewer.peek(pageId, { imageWidth: 0 }))!.image).toBeNull();

  await click(pageId, '#menu');
  const pressed = (await host.viewer.peek(pageId, { imageWidth: 0 }))!;
  expect(pressed.touch).toMatchObject({ kind: 'click', name: '메뉴', waiting: false });
  expect(pressed.touch!.at!.x).toBeLessThan(pressed.width);

  // 허락을 기다리느라 앞의 일이 끝나지 않아도 보인다
  let deny!: () => void;
  answer = () => new Promise((_, reject) => (deny = () => reject(new Error('안 됨'))));
  const asking = click(pageId, '#delete');
  asking.catch(() => undefined);
  await expect.poll(() => approvals.length).toBe(1);
  const waiting = (await host.viewer.peek(pageId, { imageWidth: 640 }))!;
  expect(waiting.image).not.toBeNull();
  expect(waiting.touch).toMatchObject({ name: '삭제', waiting: true });
  deny();
  await expect(asking).rejects.toThrow();
  expect((await host.viewer.peek(pageId, { imageWidth: 0 }))!.touch).toBeNull();

  // 사람에게 넘긴 동안에는 찍지 않는다
  await host.viewer.handOver(pageId);
  expect(await host.viewer.peek(pageId, { imageWidth: 640 })).toMatchObject({ held: true, image: null });
  await host.viewer.close(pageId);
  expect(await host.viewer.peek(pageId, { imageWidth: 640 })).toBeNull();
});
