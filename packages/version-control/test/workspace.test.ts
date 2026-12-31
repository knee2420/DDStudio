import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryStorage, createVersionControl, readWorkspace, resolveMerge, type MergeChoice } from '../src/index';
import { readBlocks } from '../dev/documentBlocks';
import { createDiskStorage } from '../src/node';
import { files, memoryHost } from './helpers';

const long = Array.from({ length: 30 }, (_, i) => `${i}번째 줄입니다`).join('\n');
const vc = createVersionControl(undefined, { readBlocks });

it('옮기면서 고친 파일을 이동으로 알아보고, 경로와 내용을 따로 되돌린다', async () => {
  const before = { 'a/회의.md': long };
  const after = { 'b/회의.md': `${long}\n\n한 줄 추가` };
  const session = vc.review(files(before), files(after));
  const [review] = session.getState().files;
  expect(review!.entry).toEqual({ kind: 'moved', path: 'b/회의.md', oldPath: 'a/회의.md', contentChanged: true });

  const { host, contents } = memoryHost(after);
  session.decide('b/회의.md', ['path'], 'rejected');
  expect(await vc.apply(host, session.operations())).toMatchObject({ ok: true });
  expect(contents()).toEqual({ 'a/회의.md': `${long}\n\n한 줄 추가` });
});

it('빈 파일끼리는 옮긴 것으로 보지 않는다', () => {
  const kinds = vc.review(files({ 'a.md': '' }), files({ 'b/c.md': '' })).getState().files.map((file) => file.entry.kind);
  expect(kinds.sort()).toEqual(['added', 'deleted']);
});

it('되돌리기로 한 것만 파일에 반영한다', async () => {
  const before = files({ 'edit.md': '원래 문장이다\n', 'gone.md': '지워질 글\n', 'pic.png': new Uint8Array([1, 2]) });
  const now = { 'edit.md': '고친 문장이다\n', 'new.md': '새 글\n', 'pic.png': new Uint8Array([1, 3]) };
  const session = vc.review(before, files(now));
  const { host, contents } = memoryHost(now);
  session.decide('edit.md', 'all', 'accepted');
  expect(session.operations()).toEqual([]);
  session.decideAll('rejected');
  expect(await vc.apply(host, session.operations())).toMatchObject({ ok: true });
  expect(contents()).toEqual(Object.fromEntries(before.map((file) => [file.path, file.content])));
});

it('반영하고 다시 견주면 남은 변경의 수락을 이어받는다', () => {
  const [before, after] = ['가 문단이다\n\n그대로\n\n나 문단이다\n', '가 문단이었다\n\n그대로\n\n나 문단이었다\n'];
  const session = vc.review(files({ 'a.md': before }), files({ 'a.md': after }));
  const [first, second] = session.getState().files[0]!.changes;
  session.decide('a.md', [first!.id], 'rejected');
  session.decide('a.md', [second!.id], 'accepted');
  const applied = session.getState().files[0]!.compose(new Set([first!.id]));
  const again = vc.review(files({ 'a.md': before }), files({ 'a.md': applied }), { previous: session.getState() }).getState();
  expect(again.files[0]!.changes.map((change) => again.decisions.get('a.md')?.get(change.id))).toEqual(['accepted']);
});

it('새로 끊어진 링크만 알린다', () => {
  const before = files({ '계획.md': '# 계획', 'a.md': '[[계획]] [[예전부터 없음]]', 'b.md': '글' });
  const after = files({ 'a.md': '[[계획]] [[예전부터 없음]] 끝', 'b.md': '글 [표](./없음.md) [집](https://x.y) `[[코드]]`' });
  const broken = Object.fromEntries(vc.review(before, after).getState().files.map((file) => [file.entry.path, file.brokenLinks]));
  expect(broken).toMatchObject({ 'a.md': ['[[계획]]'], 'b.md': ['./없음.md'] });
});

describe('반영하는 사이에 파일이 바뀌면', () => {
  const [base, agent] = ['제목\n\n첫 문단\n\n끝 문단\n', '제목\n\n에이전트가 고침\n\n끝 문단\n'];
  const reject = () => {
    const session = vc.review(files({ 'a.md': base }), files({ 'a.md': agent }));
    session.decideAll('rejected');
    return session.operations();
  };

  it('다른 곳을 고친 것은 저절로 합친다', async () => {
    const { host, contents } = memoryHost({ 'a.md': agent.replace('끝 문단', '내가 고친 끝') });
    const prepared = await vc.prepare(host, reject());
    expect(prepared).toMatchObject({ conflicts: [], mergedPaths: ['a.md'] });
    await vc.apply(host, prepared.operations);
    expect(contents()).toEqual({ 'a.md': base.replace('끝 문단', '내가 고친 끝') });
  });

  it('같은 곳이면 묻고, 고른 대로 만든다', async () => {
    const { host } = memoryHost({ 'a.md': agent.replace('에이전트가 고침', '내가 다시 고침') });
    const { operations, conflicts } = await vc.prepare(host, reject());
    expect(operations).toEqual([]);
    const merge = conflicts[0]!.merge!;
    const pick = (choice: MergeChoice) => resolveMerge(merge, new Map([['conflict:0', choice]]));
    expect(resolveMerge(merge, new Map())).toBeNull();
    expect(pick('local')).toBe('제목\n\n내가 다시 고침\n\n끝 문단\n');
    expect(pick('external')).toBe(base);
    expect(pick('both')).toBe('제목\n\n내가 다시 고침\n첫 문단\n\n끝 문단\n');
    expect(pick({ text: '새로\n씀' })).toBe('제목\n\n새로\n씀\n\n끝 문단\n');
  });

  it('준비한 뒤에 바뀌면 아무것도 고치지 않는다', async () => {
    const { host, contents } = memoryHost({ 'a.md': '전혀 다른 글' });
    expect(await vc.apply(host, reject())).toMatchObject({ ok: false, notRolledBack: [] });
    expect(contents()).toEqual({ 'a.md': '전혀 다른 글' });
  });
});

it('합친 줄바꿈은 내 글을 따르고, 깨진 JSON이 되면 고르게 한다', () => {
  expect(vc.merge('a.md', '가\r\n나\r\n', '가\r\n나\r\n', '가\r\n나\r\n다\r\n').text).toBe('가\r\n나\r\n다\r\n');
  const merged = vc.merge('a.json', '{\n"a": 1\n}', '{\n"b": 2,\n"a": 1\n}', '{\n"a": 1\n,"c": 3,\n}');
  expect(merged.text).toBeNull();
  expect(merged.regions).toHaveLength(1);
});

it('도중에 실패하면 앞서 고친 파일을 돌려놓는다', async () => {
  const now = { 'a.md': '새 a', 'b.md': '새 b', 'x.md': '새 파일' };
  const { host, contents } = memoryHost(now, { failOn: 'b.md' });
  const session = vc.review(files({ 'a.md': '옛 a', 'b.md': '옛 b' }), files(now));
  session.decideAll('rejected');
  expect(await vc.apply(host, session.operations())).toEqual({ ok: false, error: 'b.md: 쓸 수 없습니다', notRolledBack: [] });
  expect(contents()).toEqual(now);
});

it('서로 이름을 바꾼 파일도 되돌린다', async () => {
  const { host, contents } = memoryHost({ 'a.md': '가', 'b.md': '나' });
  const swap = [
    { type: 'move', from: 'a.md', to: 'b.md', content: '가', expected: '가' },
    { type: 'move', from: 'b.md', to: 'a.md', content: '나', expected: '나' },
  ] as const;
  expect(await vc.apply(host, (await vc.prepare(host, swap)).operations)).toMatchObject({ ok: true });
  expect(contents()).toEqual({ 'a.md': '나', 'b.md': '가' });
});

describe('체크포인트', () => {
  const folders: string[] = [];
  afterEach(async () => {
    for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
  });
  const disk = async () => {
    const folder = await mkdtemp(join(tmpdir(), 'ddstudio-checkpoints-'));
    folders.push(folder);
    return folder;
  };

  it('지운 파일의 이유와 문단의 이유가 남는다', async () => {
    const { checkpoints } = createVersionControl();
    const first = await checkpoints.create(files({ 'a.md': '첫 문장이다\n', 'gone.md': '글' }), { label: '처음' });
    const second = await checkpoints.create(files({ 'a.md': '고친 문장이다\n' }), { label: '정리', authorType: 'agent', reason: '겹치는 문서 정리', annotations: [{ path: 'a.md', anchor: '고친 문장', reason: '표현을 맞춤' }] });
    const reviews = Object.fromEntries((await checkpoints.review(first.id, second.id)).getState().files.map((file) => [file.entry.path, file]));
    expect(reviews['gone.md']!.reason).toBe('겹치는 문서 정리');
    expect(reviews['a.md']!.changes[0]!.reason).toBe('표현을 맞춤');
  });

  it('앱을 껐다 켜도 디스크에 남고, 그림까지 그대로 복원한다', async () => {
    const folder = await disk();
    const original = { 'a.md': '\uFEFF가나다\r\n', 'pic.png': new Uint8Array([0, 255, 128]) };
    const { host, contents } = memoryHost(original);
    const saved = await createVersionControl(createDiskStorage(folder)).checkpoints.create(await readWorkspace(host), { label: '처음' });

    const reopened = createVersionControl(createDiskStorage(folder));
    await host.write('a.md', '고침', original['a.md']);
    await host.write('new.md', '새 글', null);
    const now = (await reopened.save(host, { label: '지금' })).checkpoint;
    expect(await reopened.restore(host, saved.id)).toMatchObject({ ok: true });
    expect(contents()).toEqual(original);

    await reopened.restore(host, now.id);
    expect(contents()).toMatchObject({ 'a.md': '고침', 'new.md': '새 글' });
    expect((await reopened.checkpoints.list()).map(({ id }) => id)).toEqual(['cp-0001', 'cp-0002']);
  });

  it('고른 파일만 복원한다', async () => {
    const engine = createVersionControl();
    const saved = await engine.checkpoints.create(files({ 'a.md': '옛 a', 'b.md': '옛 b' }), { label: '처음' });
    const { host, contents } = memoryHost({ 'a.md': '새 a', 'b.md': '새 b' });
    await engine.restore(host, saved.id, { paths: ['a.md'] });
    expect(contents()).toEqual({ 'a.md': '옛 a', 'b.md': '새 b' });
  });

  it('손상된 내용으로 복원하지 않는다', async () => {
    const storage = createMemoryStorage();
    const engine = createVersionControl({ ...storage, readContent: async () => new Uint8Array([1]) });
    const saved = await engine.checkpoints.create(files({ 'a.md': '글' }), { label: '처음' });
    const { host, contents } = memoryHost({ 'a.md': '지금 글' });
    await expect(engine.restore(host, saved.id)).rejects.toThrow('손상');
    expect(contents()).toEqual({ 'a.md': '지금 글' });
  });

  it('오래된 것을 정리해도 남은 체크포인트의 내용은 지우지 않는다', async () => {
    const folder = await disk();
    const { checkpoints } = createVersionControl(createDiskStorage(folder));
    for (const text of ['하나', '둘', '셋']) await checkpoints.create(files({ 'a.md': text, 'same.md': '그대로' }), { label: text });
    expect(await checkpoints.prune(1)).toEqual(['cp-0001', 'cp-0002']);
    expect(await checkpoints.files('cp-0003')).toEqual(files({ 'a.md': '셋', 'same.md': '그대로' }));
    const contents = (await readdir(join(folder, 'contents'), { recursive: true })).filter((name) => name.endsWith('.gz'));
    expect(contents).toHaveLength(2);
    expect((await checkpoints.create(files({}), { label: '다음' })).id).toBe('cp-0004');
  });

  it('쓰다 만 파일은 목록에 들지 않는다', async () => {
    const folder = await disk();
    const { checkpoints } = createVersionControl(createDiskStorage(folder));
    await checkpoints.create(files({ 'a.md': '글' }), { label: '처음' });
    await writeFile(join(folder, 'checkpoints', 'cp-0002.json.x.tmp'), '{"id":');
    expect(await checkpoints.list()).toHaveLength(1);
  });
});
