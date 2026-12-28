import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { deleteIndexStore, openIndexStore, type IndexStore } from '../src/node';
import { useTempStore } from './tempStore';

const temp = useTempStore();
const opened: IndexStore[] = [];
afterEach(() => opened.splice(0).forEach((store) => store.close()));
const open = (path: string) => {
  const store = openIndexStore(path);
  opened.push(store);
  return store;
};
const entry = (path: string, ...terms: string[]) => ({ path, terms, body: { path } });

describe('작업 폴더 하나의 색인', () => {
  it('조각이 모두 든 파일만 준다. 찾기 문법이 될 글자도 글자로 본다', async () => {
    const store = open(join(await temp.createDir(), 'index', 'a.db'));
    await store.put([entry('가.md', '계획', '획을', 'ai'), entry('나.md', '계획', '"x')]);
    expect(await store.find(['계획'])).toEqual(['가.md', '나.md']);
    expect(await store.find(['계획', '획을'])).toEqual(['가.md']);
    expect(await store.find(['"x'])).toEqual(['나.md']);
    expect(await store.find(['OR'])).toEqual([]);
    expect(await store.find([])).toEqual(['가.md', '나.md']);
  });
  it('다시 넣고 지우면 조각도 따라 바뀌고, 닫았다 열어도 남는다', async () => {
    const path = join(await temp.createDir(), 'a.db');
    const store = openIndexStore(path);
    await store.put([entry('가.md', '옛것'), entry('나.md', '옛것')]);
    await store.put([entry('가.md', '새것')]);
    await store.remove(['나.md', '없음.md']);
    store.close();
    const again = open(path);
    expect(await again.find(['옛것'])).toEqual([]);
    expect(await again.load()).toEqual([{ path: '가.md' }]);
    await expect(store.load()).rejects.toMatchObject({ code: 'IO_ERROR' });
  });
  it('깨진 파일이면 빈 것으로 새로 연다', async () => {
    const path = join(await temp.createDir(), 'a.db');
    writeFileSync(path, '색인이 아니다'.repeat(200));
    expect(await open(path).load()).toEqual([]);
  });
  it('지우면 딸린 파일까지 없어진다', async () => {
    const path = join(await temp.createDir(), 'a.db');
    const store = openIndexStore(path);
    await store.put([entry('가.md', '글')]);
    store.close();
    deleteIndexStore(path);
    deleteIndexStore(path);
    expect(['', '-wal', '-shm'].some((suffix) => existsSync(path + suffix))).toBe(false);
  });
});
