import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../src/platform/storage/node/databaseService';
import { IndexStorageService } from '../../src/platform/storage/node/indexStorageService';
import { WorkspaceHostService } from '../../src/platform/workspaces/node/workspacesHostService';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** 진짜 폴더와 진짜 DB로 */
async function start() {
  const root = mkdtempSync(join(tmpdir(), 'dd-vault-'));
  cleanups.push(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const database = await openDatabase({ databasePath: ':memory:', backupsPath: '' });
  cleanups.push(() => database.close());
  const service = new WorkspaceHostService(database, new IndexStorageService({ indexesPath: join(root, '색인') }), {} as never, { measure: (_: string, work: () => unknown) => work() } as never, { ready: Promise.resolve(), requireRoom: () => undefined });
  cleanups.push(async () => {
    await service.current?.files.dispose();
    service.dispose();
  });
  const make = (...path: string[]) => {
    const folder = join(root, ...path);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, '글.md'), path.at(-1)!);
    return folder;
  };
  return { root, service, make, database };
}

describe('작업 폴더의 번호', () => {
  it('열린 채로 이름을 바꾸고 옮겨도 번호가 같고, 다시 열려 있다', async () => {
    const { root, service, make } = await start();
    const { id } = await service.open(make('일'));
    const seen: (string | null)[] = [];
    service.onDidChange((workspace) => seen.push(workspace?.rootPath ?? null));
    expect(await service.relocate(id, { name: '새 일' })).toMatchObject({ id, name: '새 일' });
    make('곳');
    await service.relocate(id, { parent: join(root, '곳') });
    expect(service.current).toMatchObject({ id, rootPath: join(root, '곳', '새 일') });
    expect((await service.current!.files.readFile('글.md')).content).toBe('일');
    expect(seen).toEqual([null, join(root, '새 일'), null, join(root, '곳', '새 일')]);
    expect(existsSync(join(root, '일'))).toBe(false);
  });
  it('옮긴 자리에 새로 만든 폴더는 다른 번호를 받는다', async () => {
    const { service, make } = await start();
    const { id } = await service.open(make('일'));
    await service.relocate(id, { name: '옛 일' });
    expect((await service.open(make('일'))).id).not.toBe(id);
    expect((await service.list()).map(({ name }) => name)).toEqual(['일', '옛 일']);
  });
  it('옮기지 못하면 까닭을 알리고 있던 자리에서 다시 연다', async () => {
    const { root, service, make } = await start();
    make('있음');
    const { id } = await service.open(make('일'));
    await expect(service.relocate(id, { name: '있음' })).rejects.toMatchObject({ code: 'conflict' });
    await expect(service.relocate(id, { name: '가/나' })).rejects.toMatchObject({ code: 'invalid' });
    await expect(service.relocate(id, { parent: join(root, '일') })).rejects.toMatchObject({ code: 'invalid' });
    await expect(service.relocate(id, { parent: join(root, '없는 곳') })).rejects.toThrow();
    expect(service.current).toMatchObject({ id, rootPath: join(root, '일') });
    expect((await service.current!.files.readFile('글.md')).content).toBe('일');
  });
  it('밖에서 옮긴 폴더를 다시 이으면 번호가 이어진다. 있는 폴더나 남의 폴더에는 잇지 않는다', async () => {
    const { root, service, make } = await start();
    const { id } = await service.open(make('일'));
    await service.open(make('다른 일'));
    await expect(service.relink(id, make('셋째'))).rejects.toMatchObject({ code: 'invalid' });
    renameSync(join(root, '일'), join(root, '옮긴 일'));
    await expect(service.relocate(id, { name: '새' })).rejects.toMatchObject({ code: 'not_found' });
    await expect(service.relink(id, join(root, '다른 일'))).rejects.toMatchObject({ code: 'conflict' });
    expect(await service.relink(id, join(root, '옮긴 일'))).toMatchObject({ id, name: '옮긴 일' });
    expect((await service.open(join(root, '옮긴 일'))).id).toBe(id);
  });
  it('목록에서 빼면 색인만 지우고, 다시 열면 전의 번호다', async () => {
    const { root, service, make } = await start();
    const { id } = await service.open(make('일'));
    await expect(service.forget(id)).rejects.toMatchObject({ code: 'invalid' });
    await service.open(make('다른 일'));
    new IndexStorageService({ indexesPath: join(root, '색인') }).open(id).close();
    await service.forget(id);
    expect(existsSync(join(root, '색인', `${id}.db`))).toBe(false);
    expect((await service.list()).map(({ name }) => name)).toEqual(['다른 일']);
    expect((await service.open(join(root, '일'))).id).toBe(id);
  });
  it('안에 있던 작업 폴더도 함께 옮겨 적는다', async () => {
    const { root, service, make } = await start();
    const inner = await service.open(make('일', '안'));
    const outer = await service.open(join(root, '일'));
    await service.relocate(outer.id, { name: '밖' });
    expect((await service.list()).map(({ id, rootPath }) => [id, rootPath])).toEqual([[outer.id, join(root, '밖')], [inner.id, join(root, '밖', '안')]]);
    expect(basename((await service.open(join(root, '밖', '안'))).rootPath)).toBe('안');
  });
});
