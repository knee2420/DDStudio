import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import type { TelemetryRecord } from 'telemetry';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, runScript, until, type RunningApp } from './app';

let app: RunningApp;
let server: Server;
let site: string;
beforeAll(async () => {
  server = createServer(({ url }, response) => void (url === '/robots.txt' ? response.writeHead(404).end() : response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><title>비밀 가게</title><h1>가게</h1><form method="post" action="/save"><button id="save">저장</button></form>')));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  app = await launchApp({ '글.md': '# 글\n' }, { args: ['--telemetry', '--agent-provider=scripted', `--web-origins=${site}`] });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(async () => {
  await app?.close();
  server?.closeAllConnections();
  server?.close();
});

const folder = () => join(dirname(app.vault), 'data', 'telemetry');
const read = (part: string): TelemetryRecord[] => {
  const file = join(folder(), part, 'records.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as TelemetryRecord) : [];
};

it('사람을 기다린 시간, 페이지의 단계, 일 하나의 나눔, 끝난 뒤 남은 것이 따로 남는다', { timeout: 90_000 }, async () => {
  const run = await runScript(app.page, [`web.openPage {"url":"${site}/"}`, 'web.actOnPage {"pageId":"${1.page.pageId}","action":"click","selector":"#save"}'], { scope: { uris: [], sourceIds: [], web: 'on' as const } });
  const askId = await until(async () => {
    const { activities } = (await callHost(app.page, 'workbench.agent.getActivity', { taskId: run.taskId })) as { activities: { status: string; ask: { askId: string } | null }[] };
    const found = activities.find(({ status }) => status === 'asking')?.ask?.askId;
    expect(found).toBeTruthy();
    return found!;
  });
  await app.page.waitForTimeout(1_500);
  // 보는 동안에는 숨은 창이 제 이름으로 보인다
  await until(() => expect(read('process').some(({ attributes }) => attributes['process_type'] === 'WebPage')).toBe(true));
  await callHost(app.page, 'workbench.agent.answer', { answer: { askId, choiceIds: ['once'], text: null, skipped: false } });
  await run.end();

  const span = (name: string) => until(() => {
    const found = read('agent').find((record) => record.name === name);
    if (!found) throw new Error(`아직 없습니다: ${name}`);
    return found;
  });
  const { attributes: opened } = await span('agent.tool.web.openPage');
  for (const step of ['window', 'load', 'settle', 'photo', 'encode', 'save']) expect(opened[`page_${step}_ms`], step).toEqual(expect.any(Number));
  expect(opened).toMatchObject({ shots: 1, shot_kb: expect.any(Number) });
  expect(opened).not.toHaveProperty('asking_ms');
  const pressed = await span('agent.tool.web.actOnPage');
  expect(pressed.attributes).toMatchObject({ asked: 1 });
  expect(Number(pressed.attributes['asking_ms'])).toBeGreaterThan(1_400);

  const whole = await span('agent.run') as TelemetryRecord & { durationMs: number };
  const parts = ['model_ms', 'tool_ms', 'asking_ms', 'connect_ms', 'idle_ms'].map((name) => Number(whole.attributes[name]));
  expect(whole.attributes['asking_ms']).toBe(pressed.attributes['asking_ms']);
  expect(Math.abs(parts.reduce((sum, ms) => sum + ms, 0) - whole.durationMs)).toBeLessThan(500);

  const left = await until(() => {
    const found = read('process').filter(({ name }) => name.startsWith('process.leftover_'));
    expect(found.map(({ name }) => name)).toEqual(expect.arrayContaining(['process.leftover_mb', 'process.leftover_pages', 'process.leftover_programs']));
    return found;
  });
  expect(left.find(({ name }) => name === 'process.leftover_pages')).toMatchObject({ value: 0, attributes: { pages: 0 } });
  expect(left.find(({ name }) => name === 'process.leftover_programs')).toMatchObject({ value: 0 });

  // 어느 기록에도 주소와 제목은 남지 않는다
  const all = readdirSync(folder(), { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.jsonl')).map((path) => readFileSync(join(folder(), path), 'utf8')).join('');
  expect(all).not.toContain('비밀 가게');
  expect(all).not.toContain(site);
});
