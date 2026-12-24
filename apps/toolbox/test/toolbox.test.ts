import { createMemoryProvider, FileSystemError } from 'filesystem';
import { parseOutline } from 'editor-outline';
import { compareVersions, readSequence, readVersions, rewrite, startVersion } from 'editor-sequence';
import { beforeEach, expect, it, vi } from 'vitest';
import { runCommand } from 'process-host/node';
import { pickFolder } from '../server/pickFolder';
import { readSpecNames } from '../server/specNames';
import { FileProblem, type Files } from '../src/files';
import { createLibrary } from '../src/library';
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
  file.port.apply(startVersion(file.port.getRoots(), compare));
  const changes = () => compareVersions(readVersions(file.port.getRoots())[1]!.roots!, file.port.getRoots(), compare)!;
  expect(changes().changes).toEqual([]);
  addLane(file, '서버');
  expect(changes().changes.map(({ kind, label }) => [kind, label])).toEqual([['new', '세로줄 「서버」']]);
  rewrite(file.port, changes().undo('all'));
  expect(changes().changes).toEqual([]);
  await file.flush();
  expect(await onDisk(path)).not.toContain('서버');

  // 파일을 거쳐도 패치 노트만으로 앞 버전을 되살린다
  addLane(file, '서버');
  file.port.apply(startVersion(file.port.getRoots(), compare));
  await file.flush();
  const again = await openFile(files, path);
  expect(again.getState().kind).toBe('saved');
  const [, v2, v1] = readVersions(again.port.getRoots());
  expect(v2!.roots![0]!.children[0]!.text).toBe('서버');
  expect(v1!.roots![0]!.children).toHaveLength(4);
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

it('에이전트가 명세대로 파일에 버전을 올리면, 도구 상자가 견주고 패치 노트를 적는다', async () => {
  const { path, file } = await open();
  addLane(file, '서버');
  await file.flush();
  const edit = async (reason: string, from: string, to: string) => {
    const document = JSON.parse(await onDisk(path)) as { rootNodes: { text: string; children: object[] }[] };
    const base = structuredClone(document.rootNodes.slice(0, 2));
    let history = document.rootNodes.find((node) => node.text === 'history');
    const isFirst = !history;
    if (!history) document.rootNodes.push((history = { id: 'history00001', text: 'history', children: [], createdAt: 1, updatedAt: 1 } as never));
    if (isFirst) history!.children.push({ id: 'version00001', text: 'v1 : 처음 작성', children: [], createdAt: 1, updatedAt: 1 });
    history!.children.unshift({ id: `id${reason}`, text: reason, children: [], base, createdAt: 1, updatedAt: 1 });
    const lane = document.rootNodes[0]!.children.find((node) => (node as { text: string }).text === from) as { text: string };
    lane.text = to;
    await disk.writeFile(path, JSON.stringify(document, null, 2));
    await file.checkDisk();
    await file.flush();
  };
  const notes = () => file.port.getRoots().at(-1)!.children.map((node) => [node.text, node.children.map((note) => [note.text, ...note.children.map((line) => line.text)])]);

  await edit('v2 : 이름', '서버', '저장소');
  expect(notes()).toEqual([['v2 : 이름', []], ['v1 : 처음 작성', []]]);
  const [, v1] = readVersions(file.port.getRoots());
  expect(compareVersions(v1!.roots!, file.port.getRoots(), compare)!.changes.map(({ label, kind }) => [label, kind])).toEqual([['세로줄 「저장소」', 'changed']]);

  await edit('v3 : 또', '저장소', '창고');
  expect(notes()).toEqual([['v3 : 또', []], ['v2 : 이름', [['고침 : 세로줄 「저장소」', '이름 : 「서버」 → 「저장소」']]], ['v1 : 처음 작성', []]]);
  expect(readVersions(file.port.getRoots()).slice(1).map((version) => version.roots![0]!.children[0]!.text)).toEqual(['저장소', '서버']);
  // 도구 상자가 적은 것은 파일에도 있다
  expect(file.getState().kind).toBe('saved');
  expect(await onDisk(path)).toContain('「서버」 → 「저장소」');
});

/** 부르는 법이 있는 파일을 만든다 */
const createSource = async (name: string) => {
  const file = await openFile(files, await createSequenceFile(files, ''));
  file.port.apply([{ op: 'insert_after', targetId: file.port.getRoots()[1]!.id, items: [{ text: '부르는 법', children: [{ text: '주는 것 : 찾을 말' }] }] }]);
  await file.flush();
  await disk.rename(file.getPath(), `공통/${name}.seq.outline`);
  return file.model.getDocument().id;
};

it('폴더 안의 그림을 모두 읽고, 바뀌고 옮기고 지운 것을 따라간다', async () => {
  const id = await createSource('찾기');
  await disk.writeFile('깨짐.seq.outline', '{');
  const library = createLibrary(files);
  await library.ready;
  const seen = () => library.getFiles().map(({ name, folder }) => `${folder}/${name}`);
  expect(seen()).toEqual(['공통/찾기']);
  expect(library.pathOf(id)).toBe('공통/찾기.seq.outline');

  await editOutside('공통/찾기.seq.outline', '찾을 말', '범위');
  await vi.waitFor(() => expect(library.getFiles()[0]!.sequence!.uses!.lines[0]!.text).toBe('범위'));
  await disk.rename('공통/찾기.seq.outline', '문서 찾기.seq.outline');
  await vi.waitFor(() => expect(seen()).toEqual(['/문서 찾기']));
  await createSequenceFile(files, '');
  await vi.waitFor(() => expect(seen()).toHaveLength(2));
  await disk.moveToTrash('문서 찾기.seq.outline');
  await vi.waitFor(() => expect(seen()).toEqual(['/새 시나리오']));
  library.dispose();
});

it('에이전트가 이름만 적은 부르기를 열 때와 합칠 때 원문에 잇는다', async () => {
  const id = await createSource('찾기');
  const library = createLibrary(files);
  await library.ready;
  const path = await createSequenceFile(files, '');
  const write = async (text: string) => {
    const document = JSON.parse(await onDisk(path)) as { rootNodes: { children: object[] }[] };
    document.rootNodes[1]!.children.push({ id: `id${text}`, text, children: [], createdAt: 1, updatedAt: 1 });
    await disk.writeFile(path, JSON.stringify(document));
  };
  await write('[부르기 : 찾기]');
  const file = await openFile(files, path, undefined, library.getFiles);
  expect(await file.flush()).toBe(true);
  expect(await onDisk(path)).toContain(`[부르기 : 찾기] \`${id}\``);
  await write('[부르기 : 찾기] ');
  await file.checkDisk();
  expect(await file.flush()).toBe(true);
  expect(file.port.getRoots()[1]!.children.map((node) => [node.text, node.children.map((line) => line.text)])).toEqual(Array(2).fill([`[부르기 : 찾기] \`${id}\``, ['주는 것 : 찾을 말']]));
  library.dispose();
});

it('복제한 그림은 원문과 다른 번호를 쓴다', async () => {
  const path = await createSequenceFile(files, '');
  const copy = await duplicateFile(files, path);
  const [a, b] = await Promise.all([path, copy].map(async (one) => (await openFile(files, one)).model.getDocument()));
  expect(a!.id).not.toBe(b!.id);
  expect(a!.rootNodes).toEqual(b!.rootNodes);
});
