import { describe, expect, it, vi } from 'vitest';
import { createMemoryStore } from '../src';
import { createFolder, indexOf } from '../dev/fixture';

const find = async (index: ReturnType<typeof indexOf>, text: string, more = {}) => (await index.search({ text, matchCase: false, limit: 100, ...more })).groups.map(({ path }) => path);

describe('찾기', () => {
  it('띄어쓰지 않은 한글도 찾고, 맞을 만한 파일만 읽는다', async () => {
    const folder = createFolder({ '가.md': '봄계획을 세웠다', '나.md': '여름 휴가', '그림.png': '계획' });
    const index = indexOf(folder);
    await index.open();
    folder.reads.length = 0;
    const { groups } = await index.search({ text: '계획', matchCase: false, limit: 10 });
    expect(groups).toEqual([{ path: '가.md', matches: [{ line: 1, text: '봄계획을 세웠다', ranges: [[1, 3]] }] }]);
    expect(folder.reads).toEqual(['가.md']);
    expect(await find(index, '봄')).toEqual(['가.md']);
  });
  it('조각은 모두 있어도 말이 없으면 나오지 않는다', async () => {
    const index = indexOf(createFolder({ '가.md': '계획 획득 득점' }));
    await index.open();
    expect(await find(index, '계획득점')).toEqual([]);
  });
  it('색인이 덜 되었어도 빠뜨리지 않는다', async () => {
    const folder = createFolder(Object.fromEntries(Array.from({ length: 100 }, (_, n) => [`${n}.md`, `문서 ${n}`])));
    const index = indexOf(folder);
    const opening = index.open();
    expect(await find(index, '문서 99')).toEqual(['99.md']);
    expect(index.status.phase).toBe('indexing');
    await opening;
    expect(index.status).toEqual({ phase: 'ready', done: 100, total: 100 });
  });
  it('폴더를 좁히고, 저장하지 않은 글에서 찾고, 한도에서 멈추고, 그만둔다', async () => {
    const index = indexOf(createFolder({ 'a/가.md': '같은 말 같은 말', 'b/나.md': '같은 말' }));
    await index.open();
    expect(await find(index, '같은', { accepts: (path: string) => path.startsWith('b/') })).toEqual(['b/나.md']);
    expect(await find(index, '고친 글', { texts: new Map([['b/나.md', '고친 글']]) })).toEqual(['b/나.md']);
    expect(await index.search({ text: '같은', matchCase: false, limit: 1 })).toMatchObject({ truncated: true, groups: [{ path: 'a/가.md' }] });
    await expect(index.search({ text: '같은', matchCase: false, limit: 9 }, AbortSignal.abort())).rejects.toThrow();
  });
});

describe('덜 된 색인', () => {
  const many = () => createFolder({ ...Object.fromEntries(Array.from({ length: 100 }, (_, n) => [`${n}.md`, `[[가]] #일`])), '가.md': '첫 글', '힣.md': '[[가]] [[없음]]' });

  it('화면에 보일 것은 된 만큼 바로 답하고, 이 문서가 이은 것은 빠뜨리지 않는다', async () => {
    const index = indexOf(many());
    const opening = index.open();
    const [back, all] = await Promise.all([index.backlinks('가.md', { partial: true }), index.allLinks({ partial: true })]);
    expect(index.status.phase).toBe('indexing');
    expect(back.length).toBeLessThan(101);
    expect(all.length).toBeLessThan(101);
    expect(await index.links('힣.md', { partial: true })).toEqual([{ target: '가', path: '가.md' }, { target: '없음', path: null }]);
    expect(index.status.phase).toBe('indexing');
    const changed = new Promise<void>((resolve) => index.onDidChangeLinks(resolve));
    await Promise.all([opening, changed]);
    expect((await index.backlinks('가.md', { partial: true })).length).toBe(101);
  });
  it('오래 걸리면 도중에도 더 찾았다고 알린다', async () => {
    const now = vi.spyOn(performance, 'now');
    let clock = 0;
    now.mockImplementation(() => (clock += 600));
    const index = indexOf(many());
    const phases: string[] = [];
    index.onDidChangeLinks(() => phases.push(index.status.phase));
    await index.open();
    now.mockRestore();
    expect(phases[0]).toBe('indexing');
    expect(phases.at(-1)).toBe('ready');
  });
  it('고르지 않으면 다 될 때까지 기다린다. 링크를 고칠 계획은 언제나 기다린다', async () => {
    const index = indexOf(many());
    const opening = index.open();
    const [back, plan] = await Promise.all([index.backlinks('가.md'), index.planMove([{ from: '가.md', to: '나.md' }])]);
    expect(back.length).toBe(101);
    expect(plan.length).toBe(101);
    await opening;
  });
});

describe('다시 색인', () => {
  it('다시 켜면 바뀐 파일만 읽고, 없어진 것은 잊는다', async () => {
    const folder = createFolder({ '가.md': '하나 #일', '나.md': '둘 [[가]]', '다.md': '셋' });
    const store = createMemoryStore();
    const first = indexOf(folder, { store });
    await first.open();
    first.dispose();
    folder.write('나.md', '새로 쓴 글');
    folder.files.delete('다.md');
    folder.reads.length = 0;
    const second = indexOf(folder, { store });
    await second.open();
    expect(folder.reads).toEqual(['나.md']);
    expect(await second.backlinks('가.md')).toEqual([]);
    expect(await second.tagged('일')).toEqual(['가.md']);
    expect((await store.load()).map(({ path }) => path).sort()).toEqual(['가.md', '나.md']);
  });
  it('뽑는 법이 바뀌면 모두 다시 뽑는다', async () => {
    const folder = createFolder({ '가.md': '하나' });
    const store = createMemoryStore();
    await indexOf(folder, { store }).open();
    folder.reads.length = 0;
    await indexOf(folder, { store, version: '2' }).open();
    expect(folder.reads).toEqual(['가.md']);
  });
  it('바뀐 폴더를 알려 주면 새 것, 고친 것, 없어진 것을 맞춘다', async () => {
    const folder = createFolder({ 'a/가.md': '하나', 'a/나.md': '둘' });
    const index = indexOf(folder);
    await index.open();
    const links = vi.fn();
    index.onDidChangeLinks(links);
    folder.files.delete('a/나.md');
    folder.write('a/가.md', '고친 글');
    folder.write('a/다.md', '새 글 [[가]]');
    await index.refresh(['a']);
    expect(await find(index, '둘이')).toEqual([]);
    expect(await find(index, '고친')).toEqual(['a/가.md']);
    expect((await index.backlinks('a/가.md')).map(({ path }) => path)).toEqual(['a/다.md']);
    expect(links).toHaveBeenCalledOnce();
  });
  it('잠긴 파일은 남겨 두었다가 다음에 다시 뽑는다', async () => {
    const folder = createFolder({ '가.md': '하나 [[나]]', '나.md': '' });
    const read = vi.spyOn(folder.port, 'read').mockRejectedValueOnce(new Error('잠김'));
    const index = indexOf(folder);
    await index.open();
    expect(await find(index, '하나')).toEqual(['가.md']);
    expect(await index.backlinks('나.md')).toEqual([]);
    read.mockRestore();
    await index.refresh();
    expect((await index.backlinks('나.md')).length).toBe(1);
  });
  it('담는 곳이 고장 나면 알리고, 다음 일은 다시 해 본다', async () => {
    const folder = createFolder({ '가.md': '하나' });
    const store = createMemoryStore();
    const put = vi.spyOn(store, 'put').mockRejectedValueOnce(new Error('꽉 참'));
    const index = indexOf(folder, { store });
    await expect(index.open()).rejects.toThrow('꽉 참');
    expect(await find(index, '하나')).toEqual(['가.md']);
    await index.refresh();
    expect(put).toHaveBeenCalledTimes(2);
    expect(index.status.phase).toBe('ready');
  });
});

describe('링크', () => {
  it('백링크는 줄과 제목을 함께 준다. 제 안의 링크는 빼고, 한 줄에 둘이면 묶는다', async () => {
    const index = indexOf(createFolder({ '가.md': '[[가]]', '나.md': '# 큰\n글\n## 작은\n앞 [[가]] [[가#둘]]\n', '다.md': '[[없음]] [[가]]' }));
    await index.open();
    expect(await index.backlinks('가.md')).toEqual([
      { path: '나.md', places: [{ line: 4, text: '앞 [[가]] [[가#둘]]', ranges: [[4, 5], [10, 11]], heading: '작은' }] },
      { path: '다.md', places: [{ line: 1, text: '[[없음]] [[가]]', ranges: [[9, 10]], heading: null }] },
    ]);
    expect(await index.links('다.md')).toEqual([{ target: '없음', path: null }, { target: '가', path: '가.md' }]);
    expect(await index.brokenLinks()).toEqual([{ path: '다.md', targets: ['없음'] }]);
    const links = await index.allLinks();
    expect(links.length).toBeGreaterThan(0);
    for (const { from, to } of links) expect((await index.links(from)).map(({ path }) => path)).toContain(to);
  });
  it('저장하지 않은 글을 넣으면 그 글로 본다', async () => {
    const index = indexOf(createFolder({ '가.md': '', '나.md': '[[가]]', '다.md': '' }));
    await index.open();
    const texts = new Map([['나.md', '지움'], ['다.md', '새로 [[가]]']]);
    expect((await index.backlinks('가.md', { texts })).map(({ path }) => path)).toEqual(['다.md']);
    expect(await index.links('다.md', { text: '[[나]] [[없음]]' })).toEqual([{ target: '나', path: '나.md' }, { target: '없음', path: null }]);
  });
  it('파일이 생기면 끊겼던 링크가 이어진다', async () => {
    const folder = createFolder({ '가.md': '[[나]]' });
    const index = indexOf(folder);
    await index.open();
    folder.write('나.md', '');
    await index.refresh(['나.md']);
    expect(await index.brokenLinks()).toEqual([]);
    expect((await index.backlinks('나.md')).map(({ path }) => path)).toEqual(['가.md']);
  });
});

describe('옮기기', () => {
  const plan = async (files: Record<string, string>, from: string, to: string) => {
    const index = indexOf(createFolder(files));
    await index.open();
    return (await index.planMove([{ from, to }])).map(({ path, replace, count }) => [path, Object.fromEntries(replace), count]);
  };
  it('이름이 바뀌면 그것을 이은 글만 고친다', async () => {
    expect(await plan({ '가.md': '', '나.md': '[[가]] [[가|이름]] [[다]]', '다.md': '[[나]]' }, '가.md', '새 이름.md')).toEqual([['나.md', { 가: '새 이름' }, 2]]);
  });
  it('폴더만 옮기면 이름으로 이은 링크는 그대로 두고, 경로로 이은 것만 고친다', async () => {
    expect(await plan({ 'a/가.md': '[[나]]', '나.md': '[[가]] [[a/가]]' }, 'a', 'b')).toEqual([['나.md', { 'a/가': '가' }, 1]]);
  });
  it('옮긴 자리에 같은 이름이 있으면 경로로 가른다', async () => {
    expect(await plan({ '가.md': '', 'a/나.md': '', '다.md': '[[가]] [[나]]' }, '가.md', 'b/나.md')).toEqual([['다.md', { 가: 'b/나' }, 1]]);
  });
  it('이미 끊긴 링크는 건드리지 않는다', async () => {
    expect(await plan({ '가.md': '', '나.md': '[[없음]]' }, '가.md', '없던 것.md')).toEqual([]);
  });
});

describe('찾기 칸의 말', () => {
  const files = { '회의/주간.md': '# 주간 회의\n계획을 세웠다\n초안은 버렸다 #일/회의', '보고서.md': '계획과 회의를 함께 적은 글', '봄.md': '---\ntags: [일]\n---\n꽃이 핀다' };
  const ask = async (text: string) => {
    const index = indexOf(createFolder(files));
    await index.open();
    return (await index.query({ text, matchCase: false, limit: 100 })).groups;
  };
  const paths = async (text: string) => (await ask(text)).map(({ path }) => path);
  it('낱말은 모두 든 글만, 줄마다 찾은 자리를 모두 짚는다', async () => {
    expect(await ask('회의 계획')).toEqual([
      { path: '보고서.md', matches: [{ line: 1, text: '계획과 회의를 함께 적은 글', ranges: [[0, 2], [4, 6]] }] },
      { path: '회의/주간.md', matches: [{ line: 1, text: '# 주간 회의', ranges: [[5, 7]] }, { line: 2, text: '계획을 세웠다', ranges: [[0, 2]] }, { line: 3, text: '초안은 버렸다 #일/회의', ranges: [[11, 13]] }] },
    ]);
  });
  it('빼고, 그대로 찾고, 태그와 자리로 좁힌다', async () => {
    expect(await paths('계획 -초안')).toEqual(['보고서.md']);
    expect(await paths('"함께 적은"')).toEqual(['보고서.md']);
    expect(await paths('"적은 함께"')).toEqual([]);
    expect(await paths('tag:일')).toEqual(['봄.md', '회의/주간.md']);
    expect(await paths('tag:#일/회의 content:계획')).toEqual(['회의/주간.md']);
    expect(await paths('path:회의')).toEqual(['회의/주간.md']);
    expect(await paths('file:보고 계획')).toEqual(['보고서.md']);
    expect(await paths('계획 -path:회의')).toEqual(['보고서.md']);
  });
  it('찾을 말이 없으면 첫 줄을 보이고, 줄표만 적으면 글자다', async () => {
    expect(await ask('file:봄')).toEqual([{ path: '봄.md', matches: [{ line: 4, text: '꽃이 핀다', ranges: [] }] }]);
    expect(await paths('-')).toEqual(['봄.md']);
  });
  it('쓰인 태그를 많이 쓴 것부터 센다', async () => {
    const index = indexOf(createFolder({ '가.md': '#일 #봄', '나.md': '#일' }));
    await index.open();
    expect(await index.tags()).toEqual([{ tag: '일', count: 2 }, { tag: '봄', count: 1 }]);
  });
});
