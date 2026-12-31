import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 숨은 창에서 하는 일을 사람이 옆 칸에서 본다. 보는 것이 일을 건드리지 않아야 한다
let app: RunningApp;
let server: Server;
let site = '';
const pressed: string[] = [];
/** 부르면 늦게 열리는 페이지가 열린다 */
let release: () => void = () => undefined;
beforeAll(async () => {
  mkdirSync('out/e2e', { recursive: true });
  const page = (title: string, color: string) => `<!doctype html><title>${title}</title><body style="margin:0;height:900px;background:${color}"><h1>${title}</h1><button id="menu" aria-expanded="false" style="margin:200px 400px" onclick="document.body.style.background='rgb(0,128,0)'">메뉴</button><button id="delete" onclick="fetch('/deleted')">삭제</button>`;
  server = createServer(({ url = '/' }, response) => {
    pressed.push(url);
    const send = (body: string, status = 200) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(body);
    if (url === '/robots.txt') return send('', 404);
    if (url === '/slow') return void (release = () => send(page('늦은 가게', 'rgb(0,0,255)')));
    return send(page('빨간 가게', 'rgb(255,0,0)'));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  app = await launchApp({ '글.md': '# 글\n' }, { args: ['--telemetry', '--agent-provider=scripted', `--web-origins=${site}`] });
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
});
afterAll(async () => {
  await app?.close();
  server?.closeAllConnections();
  server?.close();
});
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail') await app.page.screenshot({ path: 'out/e2e/failed-webWatch.png' });
});

const frames = () => {
  const file = join(dirname(app.vault), 'data', 'telemetry', 'features', 'records.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((line) => line.includes('features.webWatch.frame')) : [];
};

it('열리는 중부터 지금 화면을 보고, 누르는 곳이 보이며, 닫아도 일은 이어진다', { timeout: 90_000 }, async () => {
  const { page } = app;
  await page.getByRole('button', { name: 'AI 채팅' }).click();
  const chat = page.locator('.app-chat');
  const input = chat.locator('textarea.agent-input');
  await input.fill([
    `web.openPage {"url":"${site}/red"}`,
    'web.actOnPage {"pageId":"${1.page.pageId}","action":"click","selector":"#menu"}',
    `web.openPage {"url":"${site}/slow"}`,
    'web.actOnPage {"pageId":"${1.page.pageId}","action":"click","selector":"#delete"}',
    'web.closePage {"pageId":"${3.page.pageId}"}',
    '다 했습니다',
  ].join('\n'));
  await input.press('Enter');
  const tray = chat.getByRole('region', { name: '숨은 창에서 보는 웹 페이지' });
  const watch = page.locator('.app-web-watch');
  const image = watch.getByRole('img', { name: '에이전트가 보는 화면' });
  /** 보이는 그림의 가운데 색 */
  const color = () => image.evaluate(async (img: HTMLImageElement) => {
    const canvas = new OffscreenCanvas(1, 1);
    const context = canvas.getContext('2d')!;
    context.drawImage(img, img.naturalWidth * 0.8, img.naturalHeight * 0.6, 1, 1, 0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((value) => Math.round(value / 64));
  });
  // 저절로 열리지 않는다. 처음 여는 사이트면 먼저 묻는다
  const allow = chat.getByRole('button', { name: '이번만' });
  await tray.or(allow).first().waitFor();
  if (await allow.count()) await allow.click();
  await tray.getByText('2개를 보는 중').or(allow).first().waitFor();
  if (await allow.count()) await allow.click();
  await tray.getByText('2개를 보는 중').waitFor();
  expect(await watch.count()).toBe(0);
  await tray.getByRole('button', { name: '지켜보기' }).click();

  // 아직 열리는 중인 페이지도 고를 수 있고, 다른 페이지도 본다
  const picks = watch.getByRole('group', { name: '볼 페이지' });
  await picks.getByRole('button', { name: '빨간 가게' }).click();
  // 메뉴를 눌러 초록이 된 지금 모습이다
  await until(async () => expect(await color()).toEqual([0, 2, 0]));
  await picks.getByRole('button', { name: '지금 일하는 곳' }).click();
  release();

  // 허락을 기다리는 곳이 그 자리에 보인다
  await allow.waitFor();
  await watch.getByText('「삭제」 허락을 기다림').waitFor();
  const touch = watch.locator('.app-web-watch-touch[data-waiting]');
  await touch.waitFor();
  await page.screenshot({ path: 'out/e2e/web-watch.png' });
  // 그림을 눌러도 페이지에는 닿지 않는다
  await image.click({ force: true });
  expect(pressed).not.toContain('/deleted');

  // 다른 탭 뒤에 있으면 찍지 않는다. 닫아도 일은 끝까지 간다
  await until(() => expect(frames().length).toBeGreaterThan(0));
  await page.getByRole('tab', { name: '지금 보는 화면' }).getByRole('button').first().click();
  await expect.poll(() => watch.count()).toBe(0);
  await allow.click();
  await chat.getByText('다 했습니다', { exact: true }).last().waitFor();
  expect(pressed).toContain('/deleted');
  await expect.poll(() => tray.count()).toBe(0);
  expect(app.errors).toEqual([]);
});
