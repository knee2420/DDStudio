import { copyFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, runScript, until, type RunningApp } from './app';

const report = '# 보고\n\n고객은 늘었다.\n\n둘째 문단이다.\n\n```\n고객\n```\n';
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '보고.md': report, '자료/메모.md': '[wikilink target="보고"]를 본다\n고객 이야기\n', 'AGENT.md': '짧게 쓴다\n', '일.outline': '' }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
});
afterAll(() => app?.close());
const disk = (uri = '보고.md') => readFileSync(join(app.vault, uri), 'utf8');
const REPLACE = [
  'document.find {"uri":"보고.md","find":{"text":"고객","replacement":"사용자","matchCase":false,"wholeWord":false,"regex":false}}',
  'document.applyBlocks {"uri":"보고.md","snapshotId":"${1.snapshotId}","batchId":"b1","reason":"말을 맞춤","operations":[{"op":"replaceText","nodeId":"${1.hits.0.target.anchor.nodeId}","find":"${1.hits.0.text}","replace":"${1.hits.0.replacement}"}]}',
];

it('찾아서 고치면 승인 대기로 들어가고, 파일은 그대로다', async () => {
  const run = await runScript(app.page, REPLACE);
  const { status, activities } = await run.end();
  expect(status).toBe('done');
  expect(activities.map(({ command, status: how, text }) => [command, how, text])).toEqual([
    ['document.find', 'done', '찾음 2곳 · 바꿀 곳 1 · 건너뜀 1 · 애매함 0'],
    ['document.applyBlocks', 'done', '1곳 바꿈 · 승인 대기'],
  ]);
  expect(disk()).toBe(report);
  await app.page.getByRole('treeitem', { name: /보고/ }).click();
  await app.page.locator('.app-document').getByText('사용자는 늘었다').waitFor();
  await app.page.getByRole('toolbar', { name: '에이전트가 고친 곳' }).getByRole('button', { name: '모두 승인' }).click();
  await until(() => expect(disk()).toBe(report.replace('고객은', '사용자는')));
});

it('「고쳐도 됨」이면 바로 파일에 들어간다', async () => {
  const run = await runScript(app.page, ['document.inspectBlocks {"uri":"보고.md"}', 'document.applyBlocks {"uri":"보고.md","snapshotId":"${1.content.snapshotId}","batchId":"b2","reason":"덧붙임","operations":[{"op":"insert","after":"${1.content.blocks.2.nodeId}","content":"덧붙인 문단"}]}'], { permission: 'allow_edits' });
  expect((await run.end()).activities.map(({ status }) => status)).toEqual(['done', 'done']);
  await until(() => expect(disk()).toContain('둘째 문단이다.\n\n덧붙인 문단\n'));
});

it('권한과 범위 밖은 본체가 막는다', async () => {
  const readOnly = await runScript(app.page, REPLACE, { permission: 'read_only' });
  expect((await readOnly.end()).activities.at(-1)).toMatchObject({ status: 'blocked', reason: '읽기만 허락받았습니다' });
  const outside = await runScript(app.page, ['document.read {"uri":"보고.md"}', 'document.read {"uri":"../밖.md"}'], { scope: { uris: ['자료'], sourceIds: [], web: 'off' } });
  expect((await outside.end()).activities.map(({ status }) => status)).toEqual(['blocked', 'blocked']);
});

it('폴더와 문서를 찾고 약속을 읽는다', async () => {
  const run = await runScript(app.page, ['workspace.readRules', 'files.find {"how":"folder","query":""}', 'files.find {"how":"text","query":"고객"}', 'files.find {"how":"linked","query":"보고.md"}']);
  expect((await run.end()).activities.map(({ text }) => text)).toEqual(['약속 읽음', '작업 폴더 · 4개', '"고객" · 문서 2개에서 2곳', '"보고.md" · 1개']);
});

it('짚은 표시가 문서 위에 보이고, 사람이 빼면 본체가 막는다', async () => {
  await runScript(app.page, [
    'document.inspectBlocks {"uri":"보고.md"}',
    'document.mark {"marks":[{"markId":"m1","group":"바꿀 곳","target":{"uri":"보고.md","label":"둘째","anchor":{"kind":"node","nodeId":"${1.content.blocks.2.nodeId}"}},"kind":"change","shape":"box","tone":"warning","label":"바꿀 곳","fields":[],"linkTo":[],"askable":true}]}',
    '!wait 1500',
    'document.applyBlocks {"uri":"보고.md","snapshotId":"${1.content.snapshotId}","batchId":"b3","reason":"고침","operations":[{"op":"delete","from":"${1.content.blocks.2.nodeId}","to":"${1.content.blocks.2.nodeId}"}]}',
  ]).then(async (run) => {
    const bar = app.page.getByRole('toolbar', { name: '에이전트가 짚은 곳' });
    await bar.getByRole('button', { name: '바꿀 곳 1' }).click();
    await app.page.locator('.app-screen-box').waitFor();
    await app.page.screenshot({ path: 'out/e2e/agent-mark.png' });
    await bar.getByRole('button', { name: '빼기', exact: true }).click();
    await bar.getByText('0/1').waitFor();
    expect((await run.end()).activities.at(-1)).toMatchObject({ status: 'blocked', reason: '사람이 뺀 자리입니다' });
    await bar.waitFor({ state: 'detached' });
  });
});

it('고친 모습을 찍는다', async () => {
  const run = await runScript(app.page, ['document.capture {"uri":"보고.md"}']);
  expect((await run.end()).activities).toMatchObject([{ status: 'done', text: '고친 모습 봄' }]);
  const images = join(app.vault, '../data/images');
  const [image] = readdirSync(images);
  copyFileSync(join(images, image!), 'out/e2e/agent-capture.png');
});

it('에이전트가 갑자기 죽으면 하던 일은 끊김으로 남고, 다음 일은 다시 켜서 한다', async () => {
  const run = await runScript(app.page, ['!crash']).catch((error: Error) => error);
  if (!(run instanceof Error)) void run.end().catch(() => undefined);
  await until(async () => expect(await callHost(app.page, 'workbench.agent.getUnfinished', {})).toMatchObject({ runs: [{ status: 'cut' }] }));
  const next = await runScript(app.page, ['workspace.readRules']);
  expect((await next.end()).status).toBe('done');
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
