import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SpanRecord, TelemetryRecord } from 'telemetry';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

let app: RunningApp;
let folder: string;
beforeAll(async () => {
  app = await launchApp({ '비밀 계획.md': '# 제목\n\n아무도 모르는 글\n', '둘째.md': '둘째 글\n' }, { args: ['--telemetry'] });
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

it('성능 진단 HUD: Ctrl+Shift+Alt+P로 열고, 블랙박스 덤프와 CPU 프로파일을 채집한다', { timeout: 30_000 }, async () => {
  await app.page.keyboard.press('Control+Shift+Alt+P');
  const hud = app.page.getByRole('complementary', { name: '성능 진단 HUD' });
  await hud.waitFor();
  await hud.getByText('FPS').waitFor();
  await hud.getByText('Main RSS').waitFor();
  await hud.getByText('Processes (CPU / RAM)').waitFor();

  await hud.getByRole('button', { name: '30초 블랙박스 덤프' }).click();
  await until(() => {
    const dir = join(folder, 'incidents');
    expect(existsSync(dir) && readdirSync(dir).some((f) => f.startsWith('bundle-') && f.endsWith('.json'))).toBe(true);
  });

  await hud.getByRole('button', { name: '5초 CPU 프로파일' }).click();
  await until(() => {
    const dir = join(folder, 'incidents');
    expect(existsSync(dir) && readdirSync(dir).some((f) => f.startsWith('cpu-') && f.endsWith('.cpuprofile'))).toBe(true);
  }, 15_000);

  await app.page.keyboard.press('Control+Shift+Alt+P');
  await until(async () => expect(await hud.count()).toBe(0));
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

it('켜지 않으면 아무것도 남기지 않는다', async () => {
  const plain = await launchApp({ '글.md': '글\n' });
  try {
    await plain.page.getByRole('treeitem', { name: /글/ }).waitFor();
    expect(new URL(plain.page.url()).search).toBe('');
    expect(existsSync(join(dirname(plain.vault), 'data', 'telemetry'))).toBe(false);
  } finally {
    await plain.close();
  }
});
