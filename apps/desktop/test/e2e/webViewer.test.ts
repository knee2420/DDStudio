import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

// 앱 안에서 웹 보기. 페이지는 이 컴퓨터의 가짜 서버가 준다
let app: RunningApp;
let server: Server;
let base = '';
const asked: string[] = [];
beforeAll(async () => {
  server = createServer(({ url }, response) => {
    asked.push(url!);
    const page = url === '/two' ? '<title>둘째</title><article><h1>둘째 쪽</h1>' + '<p>관람객은 해마다 늘었고, 조사한 곳의 절반이 넘는 곳에서 다시 오겠다는 답이 많았다. 그래서 자리를 넓히기로 했다.</p>'.repeat(4) + '</article>' : '<title>첫째</title><h1>첫째 쪽</h1><a href="/two">다음</a><script>document.title += typeof require + typeof window.ddstudio</script>';
    response.setHeader('content-type', 'text/html; charset=utf-8').end(page);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  app = await launchApp({ '글.md': `# 글\n\n[안내 쪽](${base}/one)을 본다.\n` });
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await app.page.locator('.app-block-editor [contenteditable="true"]:visible').first().waitFor();
});
afterAll(async () => {
  await app?.close();
  server?.close();
});
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-web.png' });
  console.error(app.errors.join('\n').slice(0, 3000), asked);
});
const web = () => app.page.locator('.app-web');
const upgrade = () => app.page.locator('.app-upgrade');
const address = () => web().getByRole('textbox', { name: '주소' });
const openLink = async () => {
  await app.page.locator('.app-block-editor:visible a', { hasText: '안내 쪽' }).click({ modifiers: ['Control'] });
  await app.page.getByRole('button', { name: '앱에서 보기' }).click();
};
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
};
/** 본체가 센 웹 칸. 화면의 말이 아니다 */
const attached = () => app.electron.evaluate(({ webContents }) => webContents.getAllWebContents().filter((each) => each.getType() === 'webview').map((each) => each.getURL()));

it('무료: 안내만 하고, 화면을 속여 웹 칸을 만들어도 본체가 붙이지 않는다', async () => {
  await signIn('무료');
  await openLink();
  await upgrade().getByText('「베이직」부터').waitFor();
  await app.page.screenshot({ path: 'out/e2e/web-free.png' });
  await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
  await app.page.evaluate(`(() => {
    const view = document.createElement('webview');
    view.setAttribute('partition', 'persist:web');
    view.setAttribute('src', '${base}/one');
    document.body.append(view);
  })()`);
  await new Promise((done) => setTimeout(done, 1500));
  expect(await attached()).toEqual([]);
  expect(asked).toEqual([]);
  await app.page.evaluate(`document.querySelector('body > webview')?.remove()`);
});

it('베이직: 본문의 링크를 옆 칸에서 보고, 페이지는 앱의 문을 갖지 못한다', async () => {
  await signIn('베이직');
  await openLink();
  await until(async () => expect(await attached()).toEqual([`${base}/one`]));
  await app.page.getByRole('tab', { name: /첫째undefinedundefined/ }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/web-basic.png' });
});

it('주소를 치고, 뒤로·앞으로 가고, 웹 주소가 아니면 말한다', async () => {
  await address().fill(`${base}/two`);
  await address().press('Enter');
  await app.page.getByRole('tab', { name: '둘째' }).waitFor();
  await web().getByRole('button', { name: '뒤로' }).click();
  await until(async () => expect(await address().inputValue()).toBe(`${base}/one`));
  await web().getByRole('button', { name: '앞으로' }).click();
  await until(async () => expect(await address().inputValue()).toBe(`${base}/two`));
  await address().fill('file:///C:/Windows/win.ini');
  await address().press('Enter');
  await app.page.getByText('웹 주소가 아닙니다').first().waitFor();
  expect(await attached()).toEqual([`${base}/two`]);
});

it('보던 페이지를 대화에 붙인다', async () => {
  await web().getByRole('button', { name: '이 페이지를 대화에 붙이기' }).click();
  await app.page.locator('.app-chat').getByText(/둘째/).first().waitFor();
  const { sources } = (await callHost(app.page, 'workbench.source.list', {})) as { sources: { sourceId: string; title: string }[] };
  expect(sources.map(({ title }) => title)).toEqual(['둘째']);
  const { pieces } = (await callHost(app.page, 'workbench.source.read', { sourceId: sources[0]!.sourceId })) as { pieces: { text: string }[] };
  expect(pieces.some(({ text }) => text.includes('관람객은 해마다 늘었고'))).toBe(true);
  await app.page.screenshot({ path: 'out/e2e/web-chat.png' });
});

it('쓰던 문서의 서재에 담는다. 무료로 바꾸면 보던 웹 칸도 안내로 바뀌고 본체도 받지 않는다', async () => {
  await web().getByRole('button', { name: '서재에 담기' }).click();
  await app.page.getByText('「글」의 서재에 담았습니다').waitFor();
  await signIn('무료');
  await app.page.getByText('베이직부터 됩니다').first().waitFor();
  await until(async () => expect(await attached()).toEqual([]));
  await expect(callHost(app.page, 'workbench.source.addPage', { url: `${base}/two`, html: '<p>글</p>' })).rejects.toThrow(/베이직부터/);
  expect(app.errors).toEqual([]);
});
