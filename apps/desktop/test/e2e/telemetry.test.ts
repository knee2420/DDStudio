import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { MetricRecord, SpanRecord, TelemetryRecord } from 'telemetry';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchApp, runScript, until, type RunningApp } from './app';

let app: RunningApp;
let folder: string;
beforeAll(async () => {
  app = await launchApp({ '비밀 계획.md': '# 제목\n\n아무도 모르는 글\n', '둘째.md': '둘째 글\n' }, { args: ['--telemetry', '--agent-provider=scripted'] });
  folder = join(dirname(app.vault), 'data', 'telemetry');
  await app.page.getByRole('treeitem', { name: /비밀 계획/ }).waitFor();
});
afterAll(() => app?.close());

const read = (part: string): TelemetryRecord[] => {
  const file = join(folder, part, 'records.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as TelemetryRecord) : [];
};
const all = () => (existsSync(folder) ? readdirSync(folder).flatMap(read) : []);
const spans = () => all().filter((record): record is SpanRecord => record.kind === 'span');
const captures = () => (existsSync(join(folder, 'captures')) ? readdirSync(join(folder, 'captures')) : []);
const find = (name: string) => until(() => {
  const found = spans().filter((span) => span.name === name).at(-1);
  if (!found) throw new Error(`아직 없습니다: ${name}`);
  return found;
});
const inFlow = async (root: SpanRecord, names: string[]) => {
  await until(() => {
    const found = spans().filter((span) => span.traceId === root.traceId).map((span) => span.name);
    expect(found).toEqual(expect.arrayContaining(names));
  });
};

it('앱 켜기: 프로그램이 뜬 때부터 파일 목록이 보일 때까지 본체와 화면이 한 흐름이다', async () => {
  const open = await find('app.open');
  expect(open).toMatchObject({ status: 'ok', parentId: null, service: 'main', attributes: { build: 'built', commit: expect.any(String), run: expect.any(String) } });
  await inFlow(open, ['app.boot', 'app.database', 'app.services', 'app.workbench', 'app.scripts', 'app.settings', 'app.contributions', 'app.render', 'workspace.provider', 'ipc.handle.workbench.workspace.get']);
  const workbench = await find('app.workbench');
  expect(workbench).toMatchObject({ parentId: open.spanId, service: 'window', status: 'ok' });
  expect(open.durationMs).toBeGreaterThan(workbench.durationMs);
});

it('문서 열기: 파일 읽기와 편집기 안쪽까지 이어지고, 글자를 넣으면 따로 남는다', async () => {
  await app.page.getByRole('treeitem', { name: /비밀 계획/ }).click();
  await app.page.locator('.tiptap', { hasText: '아무도 모르는 글' }).waitFor();
  const open = await find('editor.open');
  expect(open).toMatchObject({ status: 'ok', attributes: { by: 'open', format: 'md' } });
  await inFlow(open, ['files.exists', 'files.read', 'editor.load', 'editor.create', 'editor.markdown.parse', 'editor.mount']);
  const create = await find('editor.create');
  expect(create.parentId).toBe(open.spanId);
  // 편집기의 코드를 다 불러온 뒤에 만든다
  const load = await find('editor.load');
  expect(load.parentId).toBe(open.spanId);
  expect(load.at + load.durationMs).toBeLessThanOrEqual(create.at + 5);
  expect((await find('editor.markdown.parse')).parentId).toBe(create.spanId);
  await app.page.locator('.tiptap p', { hasText: '아무도' }).click();
  await app.page.keyboard.type('가');
  expect((await find('files.write')).status).toBe('ok');
  expect((await find('editor.markdown.serialize')).traceId).not.toBe(open.traceId);
  // 같은 편집기는 다시 불러오지 않는다
  await app.page.getByRole('treeitem', { name: /둘째/ }).click();
  await app.page.locator('.tiptap', { hasText: '둘째 글' }).waitFor();
  await until(() => expect(spans().filter((span) => span.name === 'editor.open')).toHaveLength(2));
  expect(spans().filter((span) => span.name === 'editor.load')).toHaveLength(1);
});

it('에이전트가 문서를 고치면 도구, 문서 엔진, 화면에 그리기까지 한 흐름이다', { timeout: 40_000 }, async () => {
  const run = await runScript(app.page, [
    'document.inspectBlocks {"uri":"둘째.md"}',
    'document.applyBlocks {"uri":"둘째.md","snapshotId":"${1.content.snapshotId}","batchId":"b1","reason":"비밀 까닭","operations":[{"op":"setProperty","name":"비밀 속성","value":"아무도"},{"op":"insert","after":"${1.content.blocks.0.nodeId}","content":"| 아무도 | 값 |\\n| --- | --- |\\n| 하나 | 1 |"}]}',
    'document.inspectBlocks {"uri":"둘째.md"}',
    'document.applyBlocks {"uri":"둘째.md","snapshotId":"${3.content.snapshotId}","batchId":"b2","reason":"표","operations":[{"op":"editTable","nodeId":"${3.content.blocks.2.nodeId}","changes":[{"action":"addRow"},{"action":"addRow"}]}]}',
  ]);
  expect((await run.end()).activities.map(({ status, reason }) => [status, reason])).toEqual(Array.from({ length: 4 }, () => ['done', null]));
  const root = await find('agent.run');
  await inFlow(root, ['agent.tool.document.applyBlocks', 'agent.edit', 'agent.edit.apply', 'agent.edit.open', 'agent.edit.merge', 'agent.edit.propose', 'agent.edit.draw']);
  const own = spans().filter((span) => span.traceId === root.traceId);
  const [first, second] = own.filter(({ name }) => name === 'agent.tool.document.applyBlocks');
  expect(first!.attributes).toMatchObject({ operations: 2, operation_kinds: 'setProperty:1 insert:1', engine_properties_count: 1, input_chars: expect.any(Number), output_chars: expect.any(Number) });
  expect(second!.attributes).toMatchObject({ operations: 1, operation_kinds: 'editTable:1', table_changes: 'addRow:2', engine_table_count: 1, engine_table_ms: expect.any(Number) });
  // 화면이 한 일은 맡긴 도구의 아래에 있다
  const asked = own.filter(({ name }) => name === 'agent.edit');
  // 도구와 실제 일 사이에는 로그인, 팀 규칙, 요금제를 따지는 통로가 있다
  const passes = own.filter(({ name, attributes }) => name === 'request.tool' && attributes['request'] === 'document.applyBlocks');
  expect(passes.map(({ parentId }) => parentId)).toEqual([first!.spanId, second!.spanId]);
  expect(asked.map(({ parentId }) => parentId)).toEqual(passes.map(({ spanId }) => spanId));
  expect(own.filter(({ name }) => name === 'agent.edit.apply').map(({ service, parentId }) => [service, parentId])).toEqual(asked.map(({ spanId }) => ['window', spanId]));
  await until(() => {
    const engine = all().filter((record): record is MetricRecord => record.kind === 'metric' && record.name === 'editor.engine_ms');
    expect(new Set(engine.map(({ service }) => service))).toEqual(new Set(['main', 'window']));
    expect(engine.map(({ attributes }) => attributes['operation'])).toEqual(expect.arrayContaining(['read', 'table', 'properties']));
  });
});

it('폴더 바꾸기: 고른 뒤부터 새 목록이 보일 때까지 잰다', async () => {
  const other = join(dirname(app.vault), '다른 폴더');
  mkdirSync(other);
  writeFileSync(join(other, '새 글.md'), '새 글\n');
  // 사람이 고르는 데 1.5초가 걸린다
  await app.electron.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => (await new Promise((resolve) => setTimeout(resolve, 1500)), { canceled: false, filePaths: [path] });
  }, other);
  await app.page.keyboard.press('Control+O');
  await app.page.getByRole('treeitem', { name: /새 글/ }).waitFor();
  const open = await find('workspace.open');
  expect(open.status).toBe('ok');
  expect(open.durationMs).toBeLessThan(1400);
  const pick = await find('workspace.pick');
  expect(open).toMatchObject({ parentId: pick.spanId });
  expect(pick.durationMs).toBeGreaterThan(1400);
  await inFlow(open, ['workspace.leave', 'workspace.refresh', 'workspace.provider', 'workspace.release']);
});

it('화면이 멈추면 한 번만 남고, 멈춘 때와 코드의 이름이 있다. 심각하면 앞뒤가 저절로 저장된다', { timeout: 30_000 }, async () => {
  const at = await app.page.evaluate(() => new Promise<number>((resolve) => {
    setTimeout(function holdTheScreen() {
      const from = Date.now();
      while (Date.now() < from + 1500);
      resolve(from);
    });
  }));
  // 컴퓨터가 바쁘면 다른 까닭으로도 이만큼 멈춘다. 내가 멈춘 때와 겹치는 것만 본다
  const isMine = (record: { at: number }) => record.at < at + 1500 && record.at > at - 150;
  const own = () => read('web').filter((record): record is MetricRecord => record.kind === 'metric' && record.name === 'web.long_task' && record.value >= 1400 && isMine(record));
  await until(() => expect(own()).toHaveLength(1));
  await app.page.waitForTimeout(1500);
  expect(own()).toHaveLength(1);
  expect(Math.abs(own()[0]!.at - at)).toBeLessThan(150);
  expect(own()[0]!.attributes).toMatchObject({ from: 'frame', run: expect.any(String) });
  expect(JSON.stringify(own())).not.toMatch(/<메일>|<주소>/);
  const incidents = read('incidents').filter((record) => record.kind === 'incident' && record.name === 'web.long_task' && record.value >= 1400 && isMine(record));
  expect(incidents).toHaveLength(1);
  await until(() => expect(captures().some((name) => name.startsWith('bundle-'))).toBe(true));
});

it('가만히 두면 그리는 간격을 재지 않는다', async () => {
  await app.page.waitForTimeout(2500);
  const count = () => read('render').filter(({ name }) => name === 'render.frame_ms').length;
  const before = count();
  await app.page.waitForTimeout(4000);
  expect(count()).toBe(before);
  await app.page.mouse.move(300, 300, { steps: 20 });
  await until(() => expect(count()).toBeGreaterThan(before));
});

it('성능 진단: Ctrl+Shift+Alt+P로 열어 요즘의 상태를 보고, 묶음과 CPU 프로파일을 남긴다', { timeout: 40_000 }, async () => {
  await app.page.keyboard.press('Control+Shift+Alt+P');
  const panel = app.page.getByRole('complementary', { name: '성능 진단' });
  await panel.getByText('본체 메모리').waitFor();
  await panel.getByText('프로세스', { exact: true }).waitFor();
  await panel.getByText('web.long_task').first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/perf-panel.png' });
  await panel.getByRole('button', { name: '직전 30초 저장' }).click();
  await until(() => expect(captures().some((name) => name.endsWith('-manual.json'))).toBe(true));
  await panel.getByRole('button', { name: '본체 CPU 5초 재기' }).click();
  await app.page.waitForTimeout(5000);
  await until(() => expect(captures().some((name) => name.endsWith('.cpuprofile'))).toBe(true));
  await app.page.keyboard.press('Control+Shift+Alt+P');
  await until(async () => expect(await panel.count()).toBe(0));
  // 묶음에도 문서의 글과 이름, 이 컴퓨터의 경로가 없다
  const bundles = captures().filter((name) => name.startsWith('bundle-')).map((name) => readFileSync(join(folder, 'captures', name), 'utf8')).join();
  for (const secret of ['비밀', '아무도', '새 글', '작업 폴더', 'localhost', ':\\\\']) expect(bundles).not.toContain(secret);
});

it('닫을 때까지 남긴 것에 실패가 없고, 문서의 글과 이름은 없다', async () => {
  await app.electron.close();
  expect(readdirSync(folder)).toEqual(expect.arrayContaining(['app', 'commands', 'editor', 'files', 'ipc', 'workspace']));
  expect(read('errors')).toEqual([]);
  expect(read('other')).toEqual([]);
  const text = JSON.stringify(all());
  for (const secret of ['비밀', '아무도', '새 글', '다른 폴더', '작업 폴더']) expect(text).not.toContain(secret);
  expect(app.errors).toEqual([]);
});

it('켜지 않으면 재지 않는다. 화면의 실패는 이 컴퓨터의 로그에만 남고, 되풀이되면 세 번까지다', async () => {
  const plain = await launchApp({ '글.md': '글\n' });
  try {
    await plain.page.getByRole('treeitem', { name: /글/ }).waitFor();
    expect(new URL(plain.page.url()).searchParams.has('telemetry')).toBe(false);
    await plain.page.evaluate(() => {
      for (let i = 0; i < 5; i += 1) setTimeout(() => { throw new Error('시험으로 낸 오류'); });
      window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' }));
      void Promise.reject(new Error('받지 않은 약속'));
    });
    const log = () => readFileSync(join(dirname(plain.vault), 'data', 'logs', 'main.log'), 'utf8');
    await until(() => expect(log()).toContain('받지 않은 약속'));
    expect(log().match(/Error: 시험으로 낸 오류/g)).toHaveLength(3);
    expect(log()).toContain('켰습니다');
    expect(log()).not.toContain('ResizeObserver');
    expect(existsSync(join(dirname(plain.vault), 'data', 'telemetry'))).toBe(false);
  } finally {
    await plain.close();
  }
});
