import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

let app: RunningApp;
let visits = 0;
const note = '웹을 담은 글\n\n:::embed {url="https://example.com"} :::\n\n:::youtube {src="https://www.youtube.com/watch?v=aqz-KE-bpKQ" width="640" height="480" start="0"} :::\n';
beforeAll(async () => {
  app = await launchApp({ '웹.md': note, '다른 글.md': '다른 글\n' }, { args: ['--telemetry'] });
  // 앱은 YouTube만 띄우게 허락한다. 시험은 바깥에 나가지 않고 대신 답한다
  await app.page.context().route(/youtube/, (route) => {
    visits += 1;
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>재생 화면</h1>' });
  });
  await app.page.getByRole('treeitem', { name: /^웹/ }).click();
  await editor().getByText('웹을 담은 글').waitFor();
});
afterAll(() => app?.close());
const editor = () => app.page.locator('.app-block-editor:visible').first();
const frames = () => editor().locator('iframe').count();
/** 문서를 그리는 프로세스의 수. 재생 화면를 띄우면 하나씩 는다 */
const tabs = () => app.electron.evaluate(({ app: electron }) => electron.getAppMetrics().filter(({ type }) => type === 'Tab').length);

it('문서를 여는 것만으로는 바깥에 접속하지 않고, 눌러야 띄우고, 닫으면 프로세스까지 돌려준다', async () => {
  const open = editor().getByRole('button', { name: /^영상 열기/ });
  await open.waitFor();
  await editor().getByRole('button', { name: /^웹 페이지 열기/ }).waitFor();
  await app.page.waitForTimeout(1000);
  expect(await frames()).toBe(0);
  expect(visits).toBe(0);
  const before = await tabs();
  await app.page.screenshot({ path: 'out/e2e/web-embeds-closed.png' });
  await open.click();
  await editor().frameLocator('iframe').getByText('재생 화면').waitFor();
  await until(async () => expect(await tabs()).toBe(before + 1));
  await app.page.screenshot({ path: 'out/e2e/web-embeds-open.png' });
  await editor().getByRole('button', { name: '닫기' }).click();
  await until(async () => expect(await tabs()).toBe(before));
  expect(await frames()).toBe(0);
  expect(readFileSync(join(app.vault, '웹.md'), 'utf8')).toBe(note);
});

it('키보드로도 연다', async () => {
  await editor().getByRole('button', { name: /^영상 열기/ }).focus();
  await app.page.keyboard.press('Enter');
  await editor().frameLocator('iframe').getByText('재생 화면').waitFor();
  await editor().getByRole('button', { name: '닫기' }).click();
  expect(readFileSync(join(app.vault, '웹.md'), 'utf8')).toBe(note);
});

// 운영체제가 알려 주지 않으면 남기지 않는다
it.runIf(process.platform === 'win32')('앱만 쓰는 메모리를 프로세스마다, 그리고 모두 더해 남긴다', async () => {
  const file = join(app.vault, '../data/telemetry/process/records.jsonl');
  await until(() => {
    const records = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { name: string; value: number; attributes: Record<string, unknown> });
    const total = records.findLast(({ name }) => name === 'process.private_total');
    expect(total?.value).toBeGreaterThan(50);
    expect(records.filter(({ name }) => name === 'process.private').map(({ attributes }) => attributes['process_type'])).toEqual(expect.arrayContaining(['Browser', 'GPU', 'Tab']));
  });
});
