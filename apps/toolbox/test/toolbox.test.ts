import { createMemoryProvider, FileSystemError } from 'filesystem';
import { parseOutline } from 'editor-outline';
import { compareVersions, readSequence, readVersions, rewrite, startVersion } from 'editor-sequence';
import { beforeEach, expect, it, vi } from 'vitest';
import { runCommand } from 'process-host/node';
import { pickFolder } from '../server/pickFolder';
import { readSpecNames } from '../server/specNames';
import { FileProblem, type Files } from '../src/files';
import { openFile } from '../src/openFile';
import { compare } from '../src/review';
import { createFolder, createSequenceFile, createSequenceTree, duplicateFile } from '../src/tree';

vi.mock('process-host/node', () => ({ runCommand: vi.fn() }));

/** 서버 대신 메모리 폴더에 잇는다. 실패의 모양은 서버와 같게 바꾼다 */
function memoryFiles() {
  const disk = createMemoryProvider();
  const asServer =
    <A extends unknown[], T>(work: (...args: A) => Promise<T>) =>
    (...args: A) =>
      work(...args).catch((error: unknown) => {
        throw error instanceof FileSystemError ? new FileProblem(error.code, error.message) : error;
      });
  const files = {
    ...disk,
    readFile: asServer(disk.readFile),
    writeFile: asServer((path: string, content: string, version: string | null) =>
      disk.writeFile(path, content, version ? { expectedVersion: version } : { createOnly: true }),
    ),
  } as unknown as Files;
  return { disk, files };
}

let disk: ReturnType<typeof memoryFiles>['disk'];
let files: Files;
beforeEach(() => ({ disk, files } = memoryFiles()));

const open = async () => {
  const path = await createSequenceFile(files, '');
  return { path, file: await openFile(files, path) };
};
const addLane = (file: Awaited<ReturnType<typeof openFile>>, text: string) => {
  const lanes = file.port.getRoots()[0]!;
  file.port.apply([{ op: 'insert_after', targetId: lanes.id, items: [{ text }], inside: true }]);
};
const onDisk = async (path: string) => (await disk.readFile(path)).content;

it('새 시나리오는 그림으로 열리고, 고치면 파일에 남는다', async () => {
  const { path, file } = await open();
  expect(readSequence(file.port.getRoots())?.lanes).toHaveLength(4);
  addLane(file, '서버');
  expect(file.getState().kind).toBe('changed');
  expect(await file.flush()).toBe(true);
  expect(await onDisk(path)).toContain('서버');
  expect(parseOutline(await onDisk(path)).success).toBe(true);
});

it('저장하는 사이에 더 고친 것도 저장한다', async () => {
  const { path, file } = await open();
  addLane(file, '하나');
  const saving = file.flush();
  addLane(file, '둘');
  await saving;
  await file.flush();
  expect(file.getState().kind).toBe('saved');
  expect(await onDisk(path)).toContain('둘');
});

it('고친 것이 없으면 바깥에서 바뀐 것을 그대로 받는다', async () => {
  const { path, file } = await open();
  await disk.writeFile(path, (await onDisk(path)).replace('화면', '브라우저'));
  await file.checkDisk();
  expect(readSequence(file.port.getRoots())?.lanes[1]?.name).toBe('브라우저');
  expect(file.getState().kind).toBe('saved');
});

/** 다른 프로그램이 파일을 고친 것처럼 쓴다 */
const editOutside = async (path: string, from: string, to: string) => disk.writeFile(path, (await onDisk(path)).replace(from, to));
const renameLane = (file: Awaited<ReturnType<typeof openFile>>, index: number, text: string) =>
  file.port.apply([{ op: 'replace', id: file.port.getRoots()[0]!.children[index]!.id, text }]);
const laneNames = (file: Awaited<ReturnType<typeof openFile>>) => readSequence(file.port.getRoots())!.lanes.map((lane) => lane.name);

it('양쪽에서 다른 곳을 고쳤으면 묻지 않고 합치고 알린다', async () => {
  // 저장하다가 알아챌 때와, 바뀌었다는 알림을 먼저 받을 때
  for (const notice of ['flush', 'checkDisk'] as const) {
    const path = await createSequenceFile(files, '');
    const merged = vi.fn();
    const file = await openFile(files, path, merged);
    renameLane(file, 0, '나');
    await editOutside(path, '화면', '브라우저');
    await file[notice]();
    expect(await file.flush()).toBe(true);
    expect(laneNames(file)).toEqual(['나', '브라우저', 'agent 본체', 'workbench 본체']);
    expect(merged.mock.calls).toEqual([[[]]]);
    expect(parseOutline(await onDisk(path))).toMatchObject({ success: true });
    expect(await onDisk(path)).toContain('"나"');
    expect(await onDisk(path)).toContain('브라우저');
  }
});

it('같은 곳을 다르게 고쳤으면 그곳만 묻고, 나머지는 합친다', async () => {
  for (const side of ['mine', 'theirs'] as const) {
    const { path, file } = await open();
    renameLane(file, 0, '나');
    renameLane(file, 1, '내 화면');
    await editOutside(path, '화면', '남의 화면');
    await editOutside(path, 'agent 본체', '에이전트');
    const before = await onDisk(path);
    expect(await file.flush()).toBe(false);
    const state = file.getState();
    if (state.kind !== 'conflict') throw new Error(state.kind);
    expect(state.clashes).toMatchObject([{ mine: '내 화면', theirs: '남의 화면', where: null, field: '글' }]);
    expect(await onDisk(path)).toBe(before);
    await file.resolve(new Map(state.clashes.map((clash) => [clash.id, { side, clash }])));
    expect(file.getState().kind).toBe('saved');
    expect(laneNames(file)).toEqual(['나', side === 'mine' ? '내 화면' : '남의 화면', '에이전트', 'workbench 본체']);
    expect(laneNames(await openFile(files, path))).toEqual(laneNames(file));
  }
});

it('고르는 사이에 또 바뀌었으면 덮어쓰지 않고 다시 묻는다', async () => {
  const { path, file } = await open();
  renameLane(file, 1, '내 화면');
  await editOutside(path, '화면', '남의 화면');
  await file.checkDisk();
  const state = file.getState();
  if (state.kind !== 'conflict') throw new Error(state.kind);
  await editOutside(path, '남의 화면', '더 고친 화면');
  await file.resolve(new Map(state.clashes.map((clash) => [clash.id, { side: 'mine', clash }])));
  expect(file.getState()).toMatchObject({ kind: 'conflict', clashes: [{ theirs: '더 고친 화면' }] });
  expect(await onDisk(path)).toContain('더 고친 화면');
});

it('바깥에서 깨진 파일을 쓰면 덮어쓰지 않고 알린다', async () => {
  const { path, file } = await open();
  renameLane(file, 0, '나');
  await disk.writeFile(path, '{ 깨짐');
  expect(await file.flush()).toBe(false);
  expect(file.getState().kind).toBe('failed');
  expect(await onDisk(path)).toBe('{ 깨짐');
  expect(laneNames(file)[0]).toBe('나');
});

it('트리는 확장자를 감추고, 이름을 바꿀 때 다시 붙인다', async () => {
  const path = await createSequenceFile(files, '');
  await disk.writeFile('새 시나리오.seq.md', '짝 노트');
  await disk.writeFile('이미지/그림.svg', '');
  const moved = vi.fn();
  const tree = createSequenceTree(files, moved);
  const { signal } = new AbortController();
  expect((await tree.getChildren(null, signal)).map((item) => item.label)).toEqual(['새 시나리오']);
  expect(tree.validateName!(path, '')).toBeTruthy();
  await tree.rename!(path, '여기를 봐');
  expect(await disk.exists('여기를 봐.seq.outline')).toBe(true);
  expect(moved.mock.calls[0]![0](path)).toBe('여기를 봐.seq.outline');
});

it('이미 있는 이름과 겹치지 않게 만든다', async () => {
  await createSequenceFile(files, '');
  expect(await createSequenceFile(files, '')).toBe('새 시나리오 2.seq.outline');
  expect(await duplicateFile(files, '새 시나리오.seq.outline')).toBe('새 시나리오 사본.seq.outline');
  await disk.writeFile('새 폴더/가.txt', '');
  expect(await createFolder(files, '')).toBe('새 폴더 2');
});

it('스펙에서 지금 쓰는 이름만 모은다', () => {
  const line = (text: string, ...children: { text: string }[]) => ({ text, children });
  const names = readSpecNames([
    line('흐름', line('`contract.agent.` 2개', line('그대로 : `invoke` · `edit.read`', { text: '담긴 것 : `taskId`' }))),
    line('옛 contracts', { text: '`contract.edit.read` 문서 읽기' }),
    line('command', { text: '`command.agent.send` 시키기' }),
    line('history', { text: '`command.old.one`' }),
  ]);
  expect(names).toEqual(['command.agent.send', 'contract.agent.edit.read', 'contract.agent.invoke']);
});

it('버전을 견주고 거절한 것이 파일에 남는다', async () => {
  const { path, file } = await open();
  file.port.apply(startVersion(file.port.getRoots()));
  const changes = () => compareVersions(readVersions(file.port.getRoots())[1]!.roots!, file.port.getRoots(), compare)!;
  expect(changes().changes).toEqual([]);
  addLane(file, '서버');
  expect(changes().changes.map(({ kind, label }) => [kind, label])).toEqual([['new', '세로줄 「서버」']]);
  rewrite(file.port, changes().decide('all', 'rejected').nodes);
  expect(changes().changes).toEqual([]);
  await file.flush();
  expect(await onDisk(path)).not.toContain('서버');
  expect(await onDisk(path)).toContain('versionOf');
});

it.runIf(process.platform === 'win32')('폴더 고르기 창은 하나만 띄우고, 고른 것, 그만둔 것, 실패를 가린다', async () => {
  const run = vi.mocked(runCommand);
  const answer = (exitCode: number, source: 'stdout' | 'stderr', text: string) =>
    run.mockResolvedValueOnce({ result: Promise.resolve({ exitCode, signal: null, output: text ? [{ source, text }] : [] }) } as unknown as Awaited<ReturnType<typeof runCommand>>);
  answer(0, 'stdout', 'C:\\새 폴더');
  expect(await Promise.all([pickFolder('C:/가'), pickFolder('C:/가')])).toEqual(['C:\\새 폴더', 'C:\\새 폴더']);
  expect(run).toHaveBeenCalledOnce();
  expect(run.mock.calls[0]![1]!.env).toEqual({ TOOLBOX_START: 'C:\\가' });
  answer(0, 'stdout', '');
  expect(await pickFolder('C:/가')).toBeNull();
  answer(1, 'stderr', '까닭');
  await expect(pickFolder('C:/가')).rejects.toThrow('까닭');
});
