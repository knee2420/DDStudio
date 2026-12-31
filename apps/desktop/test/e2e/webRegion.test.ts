import { writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

// 웹 탭에서 사람이 자리를 짚으면, 그 자리의 글과 그림이 대화에 붙는다
const PAGE = `<!doctype html><html lang="ko"><head><title>기획전</title><style>body{margin:0;font:16px Arial}.card{position:absolute;left:40px;width:240px;height:120px;background:#ffe08a}#one{top:60px}#two{top:220px}</style></head>
<body><a href="/other" id="one" class="card">첫 상품</a><div id="two" class="card"><h3>둘째 상품</h3><input type="password" value="비밀값1234"><b>할인 \`\`\` 중</b></div></body></html>`;
let app: RunningApp;
let server: Server;
let base = '';
const asked: string[] = [];
beforeAll(async () => {
  server = createServer(({ url }, response) => (asked.push(url!), response.setHeader('content-type', 'text/html; charset=utf-8').end(PAGE)));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  app = await launchApp({ '글.md': `# 글\n\n[기획전](${base}/shop)을 본다.\n` }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await app.page.locator('.app-block-editor:visible a', { hasText: '기획전' }).click({ modifiers: ['Control'] });
  await app.page.getByRole('button', { name: '앱에서 보기' }).click();
  await app.page.getByRole('tab', { name: '기획전' }).waitFor();
});
afterAll(async () => {
  await app?.close();
  server?.closeAllConnections();
  server?.close();
});
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-webRegion.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});
const sources = async () => ((await callHost(app.page, 'workbench.source.list', {})) as { sources: { sourceId: string; title: string; format: string }[] }).sources;
/** 웹뷰 안의 자리를 진짜 마우스로 */
const inView = (events: { type: 'mouseDown' | 'mouseUp' | 'mouseMove'; x: number; y: number }[]) =>
  app.electron.evaluate(({ webContents }, list) => {
    const view = webContents.getAllWebContents().find((each) => each.getType() === 'webview')!;
    for (const { type, x, y } of list) view.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
  }, events);
const key = (keyCode: string) => app.electron.evaluate(({ webContents }, code) => webContents.getAllWebContents().find((each) => each.getType() === 'webview')!.sendInputEvent({ type: 'keyDown', keyCode: code }), keyCode);
const hasCover = () => app.electron.evaluate(({ webContents }) => webContents.getAllWebContents().find((each) => each.getType() === 'webview')!.executeJavaScript(`document.querySelector('[popover=manual]') !== null`) as Promise<boolean>);
const start = async () => {
  await app.page.getByRole('button', { name: '자리를 짚어 대화에 붙이기' }).click();
  await until(async () => expect(await hasCover()).toBe(true));
};
const idle = () => app.page.getByRole('button', { name: '자리를 짚어 대화에 붙이기' }).waitFor();

it('Esc나 단추로 그만두면 아무것도 붙지 않고 덮개가 사라진다', async () => {
  await start();
  await key('Escape');
  await idle();
  await start();
  await app.page.getByRole('button', { name: '자리 짚기 그만두기' }).click();
  await idle();
  expect(await hasCover()).toBe(false);
  expect(await sources()).toEqual([]);
});

it('끌어서 고른 자리의 글과 그림이 대화에 붙는다. 끄는 도중에 네모가 보이고, 비밀번호는 가린다', async () => {
  await start();
  await inView([{ type: 'mouseMove', x: 60, y: 240 }, { type: 'mouseDown', x: 60, y: 240 }, { type: 'mouseMove', x: 150, y: 280 }, { type: 'mouseMove', x: 220, y: 320 }]);
  await app.page.waitForTimeout(200);
  // 앱 창째로 찍으면 찍는 도구가 웹뷰의 폭을 창의 폭으로 바꿔 놓는다. 웹뷰만 찍는다
  const shown = await app.electron.evaluate(({ webContents }) => webContents.getAllWebContents().find((each) => each.getType() === 'webview')!.capturePage().then((image) => image.toPNG().toString('base64')));
  writeFileSync('out/e2e/webRegion-drag.png', Buffer.from(shown, 'base64'));
  const hint = (await app.electron.evaluate(({ webContents }) => webContents.getAllWebContents().find((each) => each.getType() === 'webview')!.executeJavaScript(`(() => { const box = document.querySelector('[popover=manual]').lastElementChild.getBoundingClientRect(); return { left: box.left, right: box.right, width: innerWidth }; })()`))) as { left: number; right: number; width: number };
  expect(hint, JSON.stringify(hint)).toSatisfy(({ left, right, width }: typeof hint) => left >= 0 && right <= width);
  await inView([{ type: 'mouseUp', x: 220, y: 320 }]);
  const found = await until(async () => {
    const all = await sources();
    expect(all).toHaveLength(2);
    return all;
  });
  expect(await hasCover()).toBe(false);
  expect(found.map(({ format }) => format).toSorted()).toEqual(['image', 'text']);
  const { text } = (await callHost(app.page, 'workbench.source.text', { uri: null, sourceId: found.find(({ format }) => format === 'text')!.sourceId, max: null })) as { text: string };
  expect(text).toContain('`#two`');
  expect(text).toContain('둘째 상품');
  expect(text).toContain('[가림]');
  expect(text).not.toContain('비밀값');
  expect(text).toContain('````html');
  await app.page.locator('.app-chat').getByText(/짚은 자리/).first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/webRegion-attached.png' });
});

it('링크를 누르면 그 링크로 가지 않고 그 자리를 고른다', async () => {
  asked.length = 0;
  await start();
  await inView([{ type: 'mouseMove', x: 100, y: 100 }, { type: 'mouseDown', x: 100, y: 100 }, { type: 'mouseUp', x: 100, y: 100 }]);
  await until(async () => expect(await sources()).toHaveLength(4));
  expect(asked).not.toContain('/other');
});
