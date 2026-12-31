import { mkdirSync } from 'node:fs';
import { openFakeWeb, type FakeWeb } from 'web-crawler/testkit';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { MY_LABELS } from '../../src/workbench/contrib/marks/common/marks';
import { callHost, launchApp, runScript, until, type RunningApp } from './app';

// 웹은 이 컴퓨터의 가짜 사이트다. 받기, 그리기, 로그인 창, 뜯는 일꾼, 저장은 모두 진짜다
let app: RunningApp;
let web: FakeWeb;
beforeAll(async () => {
  mkdirSync('out/e2e', { recursive: true });
  web = await openFakeWeb({ agentName: 'DDStudio' });
  app = await launchApp({ '글.md': '# 글\n' }, { args: ['--agent-provider=scripted', `--web-origins=${web.trusted.join(',')}`] });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(async () => {
  await app?.close();
  await web?.close();
});
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-webCrawl.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});
const shot = (name: string) => app.page.screenshot({ path: `out/e2e/webCrawl-${name}.png` });
const scope = (how: 'ask' | 'on') => ({ scope: { uris: [], sourceIds: [], web: how } });
const read = (...urls: string[]) => `web.read ${JSON.stringify({ urls })}`;
const list = () => app.page.locator('.app-tasks');
const group = (name: string) => list().getByRole('region', { name, exact: true });
const showList = async () => {
  // 껐다 켜면 열어 두었던 칸이 조금 뒤에 다시 나온다
  await app.page.getByRole('treeitem').or(list()).first().waitFor();
  if (!(await list().isVisible())) await app.page.getByRole('button', { name: /^작업(?! 폴더)/ }).first().click();
  await list().waitFor();
};

it('에이전트가 읽은 페이지가 작업 목록에 보이고, 열면 어디서 볼지 묻는다', async () => {
  const run = await runScript(app.page, [read(web.news.url('/articles/1'), web.app.url('/'))], scope('on'));
  const { activities } = await run.end();
  expect(activities.map(({ text, status }) => [text, status])).toEqual([['웹 페이지 2개 읽음', 'done']]);
  await showList();
  await group('끝남').getByRole('button', { name: / 외 1개 읽기/ }).first().click();
  const tab = app.page.locator('.app-task-tab');
  await tab.getByText('버스 요금').first().waitFor();
  // 스크립트로만 그리는 곳은 앱의 브라우저가 그려서 읽었다
  await tab.getByText('그려서 읽음').waitFor();
  await shot('tab');
  await tab.getByRole('button', { name: '/articles/1 원래 페이지 열기' }).click();
  const asking = app.page.getByRole('dialog');
  await asking.getByText(web.news.url('/articles/1')).waitFor();
  await asking.getByRole('button', { name: '취소' }).click();
});

it('자료로 올린 페이지는 읽은 글로 열리고, 마킹한 문장이 짚인다', async () => {
  const { sources } = (await callHost(app.page, 'workbench.source.list', {})) as { sources: { sourceId: string; title: string }[] };
  const { sourceId } = sources.find(({ title }) => title.startsWith('버스 요금'))!;
  const sentence = '버스 요금 예산은 3억 원이다.';
  await callHost(app.page, 'workbench.marks.save', { target: { uri: null, sourceId, snapshotId: null, anchor: null, label: '' }, add: [{ labelId: MY_LABELS[0]!.id, anchor: { kind: 'quote', exact: sentence, prefix: '', suffix: '' }, quote: sentence }] });
  await app.page.getByRole('button', { name: /오른쪽 칸/ }).click();
  await app.page.getByRole('tab', { name: '자료', exact: true }).click();
  await app.page.locator('.app-source-list').getByRole('button', { name: /버스 요금/ }).first().click();
  await app.page.locator('.app-pieces mark').first().waitFor();
  await shot('source');
});

it('에이전트 셋이 함께 읽어도 한 사이트에는 하나씩, 간격을 두고 간다', async () => {
  const from = web.guide.visits.length;
  const paths = ['/docs/start', '/docs/install', '/docs/deep'];
  const began = Date.now();
  const runs = await Promise.all(paths.map((path, index) => runScript(app.page, [read(web.guide.url(path), web.news.url(`/articles/${index + 3}`))], scope('on'))));
  for (const run of runs) expect((await run.end()).activities.map(({ status }) => status)).toEqual(['done']);
  const visits = web.guide.visits.slice(from).filter(({ path }) => paths.includes(path)).map(({ at }) => at);
  expect(visits).toHaveLength(3);
  // 설명서와 신문은 서로 기다리지 않으므로, 여섯 쪽을 차례로 읽는 것보다 빨리 끝난다
  expect(Math.min(...visits.slice(1).map((at, index) => at - visits[index]!))).toBeGreaterThanOrEqual(900);
  expect(Date.now() - began).toBeLessThan(6_000);
});

it('다른 사이트로 옮겨 가면 목록에서 묻고, 허락하면 이어 읽는다', async () => {
  web.old.set('/there', { status: 302, headers: { location: web.guide.url('/docs/use') } });
  const target = () => web.guide.visits.filter(({ path }) => path === '/docs/use').length;
  const run = await runScript(app.page, [read(web.old.url('/there'))], { ...scope('ask'), allowed: ['web.read'] });
  await showList();
  const asking = group('확인 필요');
  await asking.getByText(`${web.guide.site}을(를) 읽어도 될까요?`).waitFor();
  expect(target()).toBe(0);
  await shot('question');
  await asking.getByRole('button', { name: '앞으로도 허락' }).click();
  expect((await run.end()).activities.map(({ status }) => status)).toEqual(['done']);
  expect(target()).toBe(1);
  await list().getByText('웹 허락과 로그인').click();
  await list().getByText(web.guide.site, { exact: true }).waitFor();
  await list().getByRole('button', { name: `${web.guide.site} 읽기 허락 거두기` }).click();
  await list().getByText('항상 허용한 사이트가 없습니다').waitFor();
});

it('로그인은 사람이 창에서 하고, 창을 닫아야 이어 읽을 수 있다', async () => {
  web.members.set('/locked', ({ signedIn }) => (signedIn ? { body: `<title>회원 글</title><article><h1>회원 글</h1><p>${'회원에게만 보이는 긴 본문이다. '.repeat(20)}</p></article>` } : { status: 401, body: '로그인' }));
  const run = await runScript(app.page, [read(web.members.url('/locked'))], scope('on'));
  await showList();
  const asking = group('확인 필요');
  await asking.getByText(/로그인할까요/).waitFor();
  const go = asking.getByRole('button', { name: '로그인했으니 이어서 읽기' });
  expect(await go.isDisabled()).toBe(true);
  const opened = app.electron.waitForEvent('window');
  await asking.getByRole('button', { name: '로그인 창 열기' }).click();
  const window = await opened;
  const [name, value] = web.cookie.split('=') as [string, string];
  await app.electron.evaluate(({ session }, cookie) => session.fromPartition('persist:web').cookies.set(cookie), { url: web.members.origin, name, value });
  expect(await go.isDisabled()).toBe(true);
  await window.close();
  await until(async () => expect(await go.isDisabled()).toBe(false));
  await go.click();
  expect((await run.end()).activities.map(({ status }) => status)).toEqual(['done']);
});

it('모으는 도중에 목록에서 멈추면 요청이 멈추고, 에이전트에게는 멈췄다고 알린다', async () => {
  const run = await runScript(app.page, [`web.crawl ${JSON.stringify({ url: web.news.url('/'), scope: 'site', maxPages: 12 })}`], scope('on'));
  await showList();
  const running = group('하는 중');
  const stop = running.getByRole('button', { name: /모으기 멈추기$/ });
  await stop.waitFor();
  await until(async () => expect(await running.innerText()).toMatch(/[1-9]\d*\/\d+/));
  await shot('running');
  await stop.click();
  const { activities } = await run.end();
  expect(activities.map(({ status }) => status)).toEqual(['cancelled']);
  await running.waitFor({ state: 'detached' });
  const after = web.news.visits.length;
  await new Promise((done) => setTimeout(done, 1_500));
  expect(web.news.visits.length).toBe(after);
});

it('껐다 켜도 목록과 읽은 것이 남고, 지우면 사라진다', async () => {
  await app.restart();
  await showList();
  const done = group('끝남');
  // 웹 읽기 일곱과, 그것을 시킨 대화 하나의 마지막 줄
  await until(async () => expect(await done.getByRole('article').count()).toBe(8));
  await done.getByRole('button', { name: /지우기$/ }).first().click();
  await until(async () => expect(await done.getByRole('article').count()).toBe(7));
  await shot('finished');
  // 로그인하지 않은 곳이 401을 준 것은 화면의 오류가 아니다
  expect(app.errors).toEqual([]);
});
