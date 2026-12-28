import { describe, expect, it } from 'vitest';
import { useTempStore } from './tempStore';

const temp = useTempStore();
const claim = (id: string, uri: string, body: object, workspaceId = 'w1') => ({ id, workspaceId, keys: { task_id: 't1', uri }, body });

describe('기록 표', () => {
  it('같은 번호면 바꾸고, 넣은 순서대로 준다', async () => {
    const { records } = await temp.open(await temp.createDir());
    await records.claims.put(claim('c1', '가.md', { n: 1 }), claim('c2', '나.md', { n: 2 }));
    await records.claims.put(claim('c1', '가.md', { n: 3 }));
    expect(await records.claims.list()).toEqual([{ n: 3 }, { n: 2 }]);
    expect(await records.claims.get('c2')).toEqual({ n: 2 });
    expect(await records.claims.get('없음')).toBeNull();
  });

  it('칸과 작업 폴더로 고르고 지운다. 조건이 없으면 지우지 않는다', async () => {
    const { records } = await temp.open(await temp.createDir());
    await records.claims.put(claim('c1', '가.md', { n: 1 }), claim('c2', '가.md', { n: 2 }, 'w2'), claim('c3', '나.md', { n: 3 }));
    expect(await records.claims.list({ workspaceId: 'w1', keys: { uri: '가.md' } })).toEqual([{ n: 1 }]);
    expect(await records.claims.list({ latest: 2 })).toEqual([{ n: 2 }, { n: 3 }]);
    expect(await records.claims.list({ ids: [] })).toEqual([]);
    expect(await records.claims.remove({})).toBe(0);
    expect(await records.claims.remove({ keys: { uri: '가.md' } })).toBe(2);
  });
});

describe('글 조각', () => {
  const piece = (id: string, page: number, text: string) => ({ id, sourceId: 's1', page, text, body: { id, text } });

  it('조사가 붙은 한글도, 두 글자짜리도 찾는다', async () => {
    const { pieces } = await temp.open(await temp.createDir());
    await pieces.replace('s1', [piece('p1', 1, '전자책시장은 커졌다'), piece('p2', 2, '100%가 늘었다'), piece('p3', 2, '매출은 그대로다')]);
    const find = async (...terms: string[]) => (await pieces.search({ terms, sourceIds: ['s1'] })).pieces.map((p) => (p as { id: string }).id);
    expect(await find('전자책')).toEqual(['p1']);
    expect(await find('매출')).toEqual(['p3']);
    expect(await find('0%')).toEqual(['p2']);
    expect(await find('전자책', '매출')).toEqual(['p1', 'p3']);
    expect(await find('없는말')).toEqual([]);
  });

  it('쪽만 다시 넣으면 색인도 따라 바뀐다', async () => {
    const { pieces } = await temp.open(await temp.createDir());
    await pieces.replace('s1', [piece('p1', 1, '첫 쪽의 글'), piece('p2', 2, '잘못 읽은 글')]);
    await pieces.replace('s1', [piece('p9', 2, '바로잡은 문장')], [2]);
    expect((await pieces.list('s1')).length).toBe(2);
    expect((await pieces.search({ terms: ['잘못 읽은'], sourceIds: ['s1'] })).total).toBe(0);
    expect((await pieces.search({ terms: ['바로잡은'], sourceIds: ['s1'] })).total).toBe(1);
  });
});

describe('파일 색인', () => {
  const entry = (path: string, ...terms: string[]) => ({ path, terms, body: { path } });

  it('조각이 모두 든 파일만 준다. 찾기 문법이 될 글자도 글자로 본다', async () => {
    const { index } = await temp.open(await temp.createDir());
    await index.put('w1', [entry('가.md', '계획', '획을', 'ai'), entry('나.md', '계획', '"x')]);
    await index.put('w2', [entry('가.md', '계획')]);
    expect(await index.find('w1', ['계획'])).toEqual(['가.md', '나.md']);
    expect(await index.find('w1', ['계획', '획을'])).toEqual(['가.md']);
    expect(await index.find('w1', ['"x'])).toEqual(['나.md']);
    expect(await index.find('w1', ['OR'])).toEqual([]);
    expect(await index.load('w1')).toEqual([{ path: '가.md' }, { path: '나.md' }]);
  });

  it('다시 넣고 지우면 조각도 따라 바뀌고, 다른 폴더의 것은 남는다', async () => {
    const { index } = await temp.open(await temp.createDir());
    await index.put('w1', [entry('가.md', '옛것'), entry('나.md', '옛것')]);
    await index.put('w2', [entry('가.md', '옛것')]);
    await index.put('w1', [entry('가.md', '새것')]);
    expect(await index.find('w1', ['옛것'])).toEqual(['나.md']);
    await index.remove('w1', ['나.md']);
    expect(await index.find('w1', ['옛것'])).toEqual([]);
    await index.clear('w1');
    expect(await index.load('w1')).toEqual([]);
    expect(await index.find('w2', ['옛것'])).toEqual(['가.md']);
  });
});
