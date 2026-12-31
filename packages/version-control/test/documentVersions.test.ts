import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocumentVersions, createMemoryDocumentStorage, createVersionControl, readWorkspace } from '../src/index';
import { createDiskStorage, createDocumentStorage } from '../src/node';
import { files, memoryHost } from './helpers';

let folder: string;
beforeEach(async () => void (folder = await mkdtemp(join(tmpdir(), 'ddstudio-documents-'))));
afterEach(() => rm(folder, { recursive: true, force: true }));

describe('문서 하나의 버전', () => {
  it('문서마다 따로 쌓이고, 다시 켜도 이어진다', async () => {
    const first = createDocumentVersions(createDocumentStorage(folder));
    await first.save('글/a.md', '하나');
    await first.save('글/a.md', '둘', { label: '검토본' });
    await first.save('b.md', '다른 글');
    const again = createDocumentVersions(createDocumentStorage(folder));
    expect((await again.list('글/a.md')).map(({ id, label }) => [id, label])).toEqual([['v1', '버전 1'], ['v2', '검토본']]);
    expect(await again.read('글/a.md', 'v1')).toBe('하나');
    expect(await again.list('b.md')).toHaveLength(1);
    expect(await again.list('없는 글.md')).toEqual([]);
  });

  it('마지막과 같은 글이면 새로 만들지 않고, 이름을 주면 이름만 바꾼다', async () => {
    const versions = createDocumentVersions(createMemoryDocumentStorage());
    expect((await versions.save('a.md', '글')).outcome).toBe('created');
    expect((await versions.save('a.md', '글')).outcome).toBe('same');
    expect(await versions.save('a.md', '글', { label: '내 버전' })).toMatchObject({ outcome: 'named', version: { id: 'v1', label: '내 버전' } });
    expect(await versions.list('a.md')).toHaveLength(1);
  });

  it('이름을 바꾸거나 폴더를 옮겨도 이력이 따라가고, 그 자리의 옛 이력과 섞이지 않는다', async () => {
    const versions = createDocumentVersions(createDocumentStorage(folder));
    await versions.save('글/a.md', '옮길 글');
    await versions.save('보관/a.md', '전에 있던 글');
    await versions.move('글', '보관');
    await versions.save('보관/a.md', '옮긴 뒤');
    const again = createDocumentVersions(createDocumentStorage(folder));
    expect(await again.list('글/a.md')).toEqual([]);
    expect(await Promise.all((await again.list('보관/a.md')).map(({ id }) => again.read('보관/a.md', id)))).toEqual(['옮길 글', '옮긴 뒤']);
    // 이름이 비슷할 뿐인 폴더는 건드리지 않는다
    await again.save('보관함/b.md', '그대로');
    await again.move('보관', '지난 글');
    expect(await again.list('보관함/b.md')).toHaveLength(1);
  });

  it('겹쳐 불러도 하나도 잃지 않고, 손상된 내용은 돌려주지 않는다', async () => {
    const versions = createDocumentVersions(createDocumentStorage(folder));
    await Promise.all(['가', '나', '다'].map((text) => versions.save('a.md', text)));
    const saved = await versions.list('a.md');
    expect(saved.map(({ id }) => id)).toEqual(['v1', 'v2', 'v3']);
    const file = (await readdir(join(folder, 'contents'), { recursive: true, withFileTypes: true })).find(({ name }) => name.startsWith(saved[0]!.hash))!;
    const other = (await readdir(join(folder, 'contents'), { recursive: true, withFileTypes: true })).find(({ name }) => name.startsWith(saved[1]!.hash))!;
    await writeFile(join(file.parentPath, file.name), await readFile(join(other.parentPath, other.name)));
    await expect(versions.read('a.md', 'v1')).rejects.toThrow('손상');
  });
});

describe('커밋의 요약', () => {
  it('앞에서 달라진 파일이 함께 적힌다', async () => {
    const { checkpoints } = createVersionControl(createDiskStorage(folder));
    const first = await checkpoints.create(files({ 'a.md': '하나', 'b.md': '그대로' }), { label: '처음' });
    await checkpoints.create(files({ 'a.md': '둘', 'b.md': '그대로', 'c.md': '새 글' }), { label: '다음' });
    const [one, two] = await checkpoints.summaries();
    expect(one).toMatchObject({ changes: null, fileCount: 2 });
    expect(one).not.toHaveProperty('files');
    expect(two!.parentId).toBe(first.id);
    expect(two!.changes!.map(({ path, kind }) => [path, kind])).toEqual([['a.md', 'modified'], ['c.md', 'added']]);
  });

  it('요약이 없던 옛 체크포인트도 읽고, 옛 목록은 고치지 않는다', async () => {
    const { checkpoints } = createVersionControl(createDiskStorage(folder));
    await checkpoints.create(files({ 'a.md': '글' }), { label: '처음' });
    const path = join(folder, 'checkpoints', 'cp-0001.json');
    const { changes: _changes, ...old } = JSON.parse(await readFile(path, 'utf8'));
    await writeFile(path, JSON.stringify(old));
    await rm(join(folder, 'summaries'), { recursive: true });
    const again = createVersionControl(createDiskStorage(folder)).checkpoints;
    expect(await again.summaries()).toMatchObject([{ id: 'cp-0001', fileCount: 1 }]);
    expect(await again.files('cp-0001')).toEqual(files({ 'a.md': '글' }));
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(old);
  });

  it('앞을 정해 주면 그것과 견주어, 같으면 만들지 않는다', async () => {
    const vc = createVersionControl(createDiskStorage(folder));
    const { host } = memoryHost({ 'a.md': '글' });
    const { checkpoint } = await vc.save(host, { label: '옛것', authorType: 'agent' });
    const mine = await vc.save(host, { label: '첫 커밋', parentId: null });
    expect(mine).toMatchObject({ created: true, checkpoint: { changes: null } });
    expect(mine.checkpoint.id).not.toBe(checkpoint.id);
    expect((await vc.save(host, { label: '다시', parentId: mine.checkpoint.id })).created).toBe(false);
    await host.write('a.md', '고침', '글');
    await vc.restore(host, mine.checkpoint.id);
    // 되돌려도 저절로 남는 것은 없다
    expect(await vc.checkpoints.summaries()).toHaveLength(2);
    expect(await readWorkspace(host)).toEqual(files({ 'a.md': '글' }));
  });
});
