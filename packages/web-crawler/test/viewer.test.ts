import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchElectronWeb, type ElectronHost } from '../src/testkit/electron/launch';

const { signal } = new AbortController();
const SHOTS = join(import.meta.dirname, '../.vitest/viewer');
const card = (index: number) => `<li class="card"><h3>상품 ${index}</h3><p>${index}번째 설명입니다</p></li>`;
const SHOP = `<!doctype html><html lang="ko"><head><title>가게</title><meta name="description" content="겨울옷 가게">
<style>
:root { --brand: #0055ff; --gap: 24px; }
* { box-sizing: border-box } body { margin: 0; font: 16px/24px Arial; color: #222; background: #fff }
header { position: sticky; top: 0; display: flex; gap: 16px; padding: 16px; background: var(--brand); color: #fff }
.hero { height: 700px; background: #ffe08a; padding: 48px }
.list { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--gap); padding: 24px; margin: 0; list-style: none }
.card { height: 300px; border-radius: 12px; box-shadow: 0 2px 8px #0003; padding: 16px; background: #f4f4f4 }
footer { height: 200px; background: #333; color: #fff }
@media (max-width: 700px) { .list { grid-template-columns: 1fr } }
</style></head><body>
<header><a href="/shop">처음</a><button>메뉴</button><form role="search"><input type="search" placeholder="찾기"><input type="password" name="pw" value="비밀값1234"><input type="hidden" name="csrf" value="토큰5678"></form></header>
<main><section class="hero" aria-label="기획전"><h1>겨울 기획전</h1><p id="made"></p><p id="late"></p></section>
<ul class="list">${Array.from({ length: 9 }, (_, index) => card(index + 1)).join('')}</ul></main>
<footer>문의</footer>
<script>
  const seen = [];
  alert('막아야 하는 알림'); seen.push('alert'); seen.push(String(confirm('?')));
  print(); seen.push(String(print).includes('native') ? '진짜 인쇄' : '인쇄 막힘');
  seen.push(document.visibilityState, String(document.hasFocus()));
  document.querySelector('#made').textContent = seen.join(' / ');
  document.cookie = 'visit=1';
  new IntersectionObserver(([entry], watch) => { if (entry.isIntersecting) { watch.disconnect(); document.querySelector('footer').textContent = '내려와야 보이는 글'; } }).observe(document.querySelector('footer'));
  Notification.requestPermission().then((answer) => document.querySelector('#late').textContent = '알림 ' + answer);
</script></body></html>`;

const servers: Server[] = [];
async function serve(routes: Record<string, { status?: number; type?: string; body?: string; headers?: Record<string, string> }>) {
  const asked: { path: string; cookie: string }[] = [];
  const server = createServer(({ url = '/', headers }, response) => {
    asked.push({ path: url, cookie: headers.cookie ?? '' });
    const { status = 200, type = 'text/html; charset=utf-8', body = '', headers: more = {} } = routes[url] ?? { status: 404, body: '<h1>없음</h1>' };
    response.writeHead(status, { 'content-type': type, 'access-control-allow-origin': '*', ...more }).end(body);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { asked, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
let host: ElectronHost;
let open: Awaited<ReturnType<typeof serve>>;
let inside: Awaited<ReturnType<typeof serve>>;

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  inside = await serve({ '/': { body: '<title>안쪽</title><h1>안쪽 화면</h1>' }, '/data': { type: 'text/plain', body: '사내 비밀' } });
  open = await serve({
    '/shop': { body: SHOP },
    '/denied': { status: 403, body: '<title>거절</title><p>접근 권한이 없습니다</p>' },
    '/robot': { status: 503, body: '<div class="g-recaptcha"></div>' },
    '/private': { status: 302, headers: { location: '/login' } },
    '/login': { body: '<form><input type="password"></form>' },
    '/file': { type: 'application/zip', body: 'PK' },
    '/sneaky': { status: 302, headers: { location: `${inside.origin}/` } },
    '/peek': { body: `<title>엿보기</title><p id="out">아직</p><script>fetch('${inside.origin}/data').then((r) => r.text(), () => '막힘').then((text) => { document.querySelector('#out').textContent = text; })</script>` },
    '/app': { body: '<style>body{margin:0;height:100vh;overflow:hidden}#scroll{height:100vh;overflow:auto}#scroll div{height:1000px}</style><title>앱</title><div id="scroll"><div style="background:red">하나</div><div style="background:lime">둘</div><div style="background:blue">셋</div></div>' },
  });
  host = await launchElectronWeb({ trust: [open.origin], env: { VIEWER_IDLE_MS: '4000' } });
}, 60_000);
afterAll(async () => {
  await host?.close();
  for (const server of servers) server.close();
});
const save = (name: string, bytes: Uint8Array) => writeFileSync(join(SHOTS, `${name}.png`), bytes);

it('사람에게 보이지 않게 열고, 화면마다 찍고, 구조와 스타일을 읽는다', async () => {
  const page = await host.viewer.open(`${open.origin}/shop`, { signal });
  expect(page).toMatchObject({ title: '가게', status: 200, width: 1280, viewHeight: 900 });
  expect(page.height).toBeGreaterThan(1_800);
  expect(await host.windows()).toEqual([{ visible: false, focused: false }]);

  const { shots, left } = await host.viewer.shoot(page.pageId, { signal, screens: 6 });
  shots.forEach(({ bytes }, index) => save(`shop-${index + 1}`, bytes));
  expect(shots.map(({ width, height }) => [width, height])).toEqual(shots.map(() => [1280, 900]));
  expect(shots).toHaveLength(3);
  expect(left).toBe(0);
  expect((await host.viewer.html(page.pageId, { signal, selector: 'footer' })).html).toContain('내려와야 보이는 글');

  const look = await host.viewer.look(page.pageId, { signal });
  expect(look).toMatchObject({ language: 'ko', description: '겨울옷 가게' });
  expect(look.sections.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['header', 'main', 'section', 'footer']));
  expect(look.parts.find(({ name }) => name === 'li.card')).toMatchObject({ count: 9, sample: expect.stringContaining('상품 1') });
  expect(look.variables).toContainEqual({ name: '--brand', value: '#0055ff' });
  expect(look.breakpoints).toEqual(['(max-width: 700px)']);
  expect(look.fonts[0]!.value).toMatch(/^Arial 16px\/24px 400$/);
  expect(look.backgrounds.map(({ value }) => value)).toContain('rgb(255, 224, 138)');
  expect(look.controls.map(({ name }) => name)).toEqual(expect.arrayContaining(['처음', '메뉴', '찾기']));

  const narrow = await host.viewer.shoot(page.pageId, { signal, width: 390 });
  save('shop-390', narrow.shots[0]!.bytes);
  expect(narrow.page).toMatchObject({ width: 390 });
  expect(narrow.page.height).toBeGreaterThan(3_000);
  await host.viewer.close(page.pageId);
  expect(await host.windows()).toEqual([]);
});

it('알림·인쇄·권한 창을 띄우지 않고, 적힌 비밀은 가린다', async () => {
  const { pageId } = await host.viewer.open(`${open.origin}/shop`, { signal });
  expect((await host.viewer.html(pageId, { signal, selector: '#made' })).html).toContain('alert / false / 인쇄 막힘 / visible / true');
  expect((await host.viewer.html(pageId, { signal, selector: '#late' })).html).toContain('알림 denied');
  const { html } = await host.viewer.html(pageId, { signal, selector: 'body' });
  expect(html).not.toMatch(/비밀값1234|토큰5678|막아야 하는/);
  const button = await host.viewer.html(pageId, { signal, selector: '.card' });
  expect(button).toMatchObject({ matches: 9, style: { 'border-radius': '12px', padding: '16px' } });
  await expect(host.viewer.html(pageId, { signal, selector: '[[' })).rejects.toMatchObject({ code: 'bad_address' });
  await expect(host.viewer.shoot(pageId, { signal, selector: '#none' })).rejects.toMatchObject({ code: 'not_found' });
  const { shots: [part] } = await host.viewer.shoot(pageId, { signal, selector: '.card:nth-of-type(5)' });
  save('card', part!.bytes);
  expect(part).toMatchObject({ height: 300 });
  await host.viewer.closeAll();
});

it('문서가 아니라 안쪽 칸이 구르는 화면도 끝까지 찍는다', async () => {
  const { pageId, height } = await host.viewer.open(`${open.origin}/app`, { signal });
  expect(height).toBe(3_000);
  const { shots } = await host.viewer.shoot(pageId, { signal, screens: 9 });
  expect(shots.map(({ top }) => top)).toEqual([0, 900, 1_800, 2_100]);
  await host.viewer.closeAll();
});

it('막은 사이트는 막혔다고 하고 창을 남기지 않는다', async () => {
  const codeOf = (path: string) => host.viewer.open(`${open.origin}${path}`, { signal }).then(() => '열림', ({ code }: { code: string }) => code);
  expect(await Promise.all([codeOf('/denied'), codeOf('/robot'), codeOf('/private')])).toEqual(['blocked', 'blocked', 'needs_login']);
  expect(await codeOf('/file')).toBe('network');
  expect(await host.windows()).toEqual([]);
});

it('안쪽 주소는 사람이 준 것만 열고, 바깥 페이지는 안쪽을 엿보지 못한다', async () => {
  await expect(host.viewer.open(`${inside.origin}/`, { signal })).rejects.toMatchObject({ code: 'inside_address' });
  await expect(host.viewer.open(`${open.origin}/sneaky`, { signal })).rejects.toMatchObject({ code: 'inside_address' });
  const { pageId } = await host.viewer.open(`${open.origin}/peek`, { signal });
  expect((await host.viewer.html(pageId, { signal, selector: '#out' })).html).toContain('막힘');
  expect(inside.asked).toEqual([]);
  expect(await host.viewer.open(`${inside.origin}/`, { signal, inside: true })).toMatchObject({ title: '안쪽' });
  await host.viewer.closeAll();
});

it('쿠키를 남기지 않고, 창의 수를 지키고, 쓰지 않으면 닫는다', async () => {
  open.asked.length = 0;
  await host.viewer.open(`${open.origin}/shop`, { signal });
  expect(open.asked[0]).toEqual({ path: '/shop', cookie: '' });
  await Promise.all([host.viewer.open(`${open.origin}/app`, { signal }), host.viewer.open(`${open.origin}/app`, { signal })]);
  await expect(host.viewer.open(`${open.origin}/app`, { signal })).rejects.toMatchObject({ code: 'rate_limited' });
  await expect.poll(() => host.windows(), { timeout: 8_000 }).toEqual([]);
  const stop = new AbortController();
  const stopped = host.viewer.open(`${open.origin}/shop`, { signal: stop.signal });
  stop.abort(new Error('그만'));
  await expect(stopped).rejects.toThrow('그만');
  await expect.poll(() => host.windows()).toEqual([]);
});
