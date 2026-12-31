import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalLightProvider } from 'filesystem/node';
import { describe, expect, it } from 'vitest';
import { hostOf } from '../dev/workspace';
import { createVersionControl, resolveConflict, type FileContent, type PreparedMerge } from '../src/index';
import { files, memoryHost, seeded } from './helpers';

type Tree = Record<string, FileContent>;
const vc = createVersionControl();
const doc = (name: string, edit = '') => Array.from({ length: 12 }, (_, i) => `${name} ${i}째 줄${i === 5 ? edit : ''}`).join('\n');
const BASE: Tree = { '기획/a.md': doc('a'), '기획/b.md': doc('b'), '기획/안/c.md': doc('c'), '자료/d.md': doc('d') };
/** 폴더째 옮긴 모습 */
const moved = (tree: Tree, from: string, to: string): Tree => Object.fromEntries(Object.entries(tree).map(([path, content]) => [path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path, content]));
const without = (tree: Tree, ...paths: string[]): Tree => Object.fromEntries(Object.entries(tree).filter(([path]) => !paths.includes(path)));
const sorted = (tree: Tree) => Object.fromEntries(Object.entries(tree).sort(([a], [b]) => (a < b ? -1 : 1)));

/** base에서 갈라져 둘이 따로 고친 뒤, mine을 theirs가 있는 원본에 합친다 */
async function merge(base: Tree, mine: Tree, theirs: Tree) {
  const engine = createVersionControl();
  const scanned = await engine.scan(memoryHost(base).host);
  const { host, contents } = memoryHost(theirs);
  const prepared = await engine.prepareMerge(host, { base: scanned, before: files(base), after: files(mine) });
  if (prepared.conflicts.length === 0) expect(await engine.apply(host, prepared.operations, prepared.folders)).toMatchObject({ ok: true });
  return { prepared, result: contents(), host, clashes: prepared.conflicts.map(({ reason, path }) => `${reason} ${path}`).sort() };
}
/** 누가 먼저 합쳐도 같아야 한다 */
async function both(base: Tree, a: Tree, b: Tree, expected: Tree) {
  for (const [mine, theirs] of [[a, b], [b, a]] as const) {
    const { result, clashes } = await merge(base, mine, theirs);
    expect(clashes).toEqual([]);
    expect(result).toEqual(sorted(expected));
  }
}

describe('한쪽이 폴더를 옮기면', () => {
  const shelf = moved(BASE, '기획', '보관');

  it('다른 쪽이 고친 것이 따라간다', () => both(BASE, shelf, { ...BASE, '기획/안/c.md': doc('c', ' 고침') }, { ...shelf, '보관/안/c.md': doc('c', ' 고침') }));
  it('다른 쪽이 새로 만든 것도 따라가고 옛 폴더가 되살아나지 않는다', () => both(BASE, shelf, { ...BASE, '기획/안/새.md': '새 글' }, { ...shelf, '보관/안/새.md': '새 글' }));
  it('옮기면서 고친 것과 다른 쪽이 고친 것을 합친다', () =>
    both(BASE, { ...shelf, '보관/a.md': `${doc('a')}\n끝` }, { ...BASE, '기획/a.md': doc('a', ' 고침') }, { ...shelf, '보관/a.md': `${doc('a', ' 고침')}\n끝` }));
  it('둘 다 같은 곳으로 옮겼으면 할 일이 없다', () => both(BASE, shelf, shelf, shelf));

  it('다른 쪽이 지운 것은 어느 쪽이 먼저든 묻는다', async () => {
    const deleted = without(BASE, '기획/a.md');
    const late = await merge(BASE, deleted, shelf);
    expect([late.clashes, late.result]).toEqual([['moved 보관/a.md'], sorted(shelf)]);
    // 그래도 지우겠다고 하면 옮긴 자리의 것을 지운다
    await vc.apply(late.host, resolveConflict(late.prepared.conflicts[0]!, 'overwrite'));
    expect(await late.host.read('보관/a.md')).toBeNull();
    expect((await merge(BASE, shelf, deleted)).clashes).toEqual(['missing 기획/a.md']);
  });

  it('둘이 다른 곳으로 옮겼으면 정하지 않는다', async () => {
    const { clashes } = await merge(BASE, shelf, moved(BASE, '기획', '끝난 일'));
    expect(clashes).toEqual(['moved 끝난 일/a.md', 'moved 끝난 일/b.md', 'moved 끝난 일/안/c.md']);
  });

  it('바깥 폴더와 안의 폴더를 따로 옮긴 것은 함께 반영한다', () => both(BASE, shelf, moved(BASE, '기획/안', '기획/밖'), moved(shelf, '보관/안', '보관/밖')));
  it('안의 파일 하나만 다른 폴더로 뺀 것도 지킨다', () =>
    both(BASE, shelf, { ...without(BASE, '기획/a.md'), '자료/a.md': doc('a') }, { ...without(shelf, '보관/a.md'), '자료/a.md': doc('a') }));

  it('서로 상대의 폴더 안으로 옮겼으면 정하지 않는다', async () => {
    const { clashes } = await merge(BASE, moved(BASE, '기획', '자료/기획'), moved(BASE, '자료', '기획/자료'));
    expect(clashes.length).toBeGreaterThan(0);
  });

  it('옮긴 자리에 같은 이름이 있으면 덮어쓰지 않는다', async () => {
    const { clashes, result } = await merge(BASE, { ...BASE, '기획/새.md': '내 것' }, { ...shelf, '보관/새.md': '남의 것' });
    expect([clashes, result['보관/새.md']]).toEqual([['occupied 보관/새.md'], '남의 것']);
  });

  it('여러 폴더로 나눠 옮겼으면 새 파일은 제자리에 둔다', async () => {
    const split = { ...without(BASE, '기획/a.md', '기획/b.md', '기획/안/c.md'), '가/a.md': doc('a'), '나/b.md': doc('b'), '다/c.md': doc('c') };
    expect((await merge(BASE, { ...BASE, '기획/새.md': '새 글' }, split)).result).toEqual(sorted({ ...split, '기획/새.md': '새 글' }));
  });

  it('담아 가지 않은 파일이 남아 있으면 폴더째 옮긴 것으로 보지 않는다', async () => {
    const engine = createVersionControl();
    const { host, contents } = memoryHost(BASE);
    const base = await engine.scan(host);
    const prepared = await engine.prepareMerge(host, { base, before: files({ '기획/a.md': doc('a') }), after: files({ '보관/a.md': doc('a') }) });
    expect(prepared.folders).toEqual([]);
    // 하나뿐인 파일을 뺐어도 폴더가 남아 있으면 마찬가지다
    const single = { base, before: files(BASE), after: files({ ...without(BASE, '자료/d.md'), '기획/d.md': doc('d') }) };
    expect([engine.compare(single).folders, engine.compare({ ...single, folders: ['자료', '기획'] }).folders]).toEqual([[{ from: '자료', to: '기획' }], []]);
    await engine.apply(host, prepared.operations, prepared.folders);
    expect(Object.keys(contents())).toEqual(['기획/b.md', '기획/안/c.md', '보관/a.md', '자료/d.md']);
  });
});

describe('똑같은 파일이 여럿이면', () => {
  const base: Tree = { '가/틀.md': doc('틀'), '가/가.md': doc('가'), '나/틀.md': doc('틀'), '나/나.md': doc('나') };

  it('함께 옮겨진 다른 파일을 보고 제자리를 찾는다', async () => {
    const theirs = moved(moved(base, '가', '하'), '나', '가운데');
    await both(base, { ...base, '가/틀.md': doc('틀', ' 가에서') }, theirs, { ...theirs, '하/틀.md': doc('틀', ' 가에서') });
    await both(base, { ...base, '나/틀.md': doc('틀', ' 나에서') }, theirs, { ...theirs, '가운데/틀.md': doc('틀', ' 나에서') });
  });

  it('어느 것인지 알 수 없으면 짐작하지 않는다', async () => {
    const twins: Tree = { '가/틀.md': doc('틀'), '나/틀.md': doc('틀') };
    const theirs = { '하/틀.md': doc('틀'), '가운데/틀.md': doc('틀') };
    const { clashes, result } = await merge(twins, { ...twins, '가/틀.md': doc('틀', ' 가에서') }, theirs);
    expect(clashes).toHaveLength(1);
    expect(result).toEqual(sorted(theirs));
  });
});

it('이름의 대소문자만 바꾸며 다시 쓴 것은 같은 파일로 본다', async () => {
  const { prepared, result } = await merge({ 'note.md': '가' }, { 'Note.md': '전혀 다른 글' }, { 'note.md': '가' });
  expect(prepared.operations).toEqual([{ type: 'move', from: 'note.md', to: 'Note.md', content: '전혀 다른 글', expected: '가' }]);
  expect(result).toEqual({ 'Note.md': '전혀 다른 글' });
});

it('진짜 폴더에서 이름의 대소문자만 바꿔도 바뀌고, 숨은 파일과 빈 폴더도 따라가 옛 폴더가 남지 않는다', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ddstudio-branch-'));
  const provider = await createLocalLightProvider({ rootDir: root });
  try {
    await mkdir(join(root, 'Docs', '빈 폴더'), { recursive: true });
    await writeFile(join(root, 'Docs', '.숨김'), '설정');
    await writeFile(join(root, 'Docs', 'a.md'), doc('a'));
    const host = hostOf(provider);
    for (const [from, to] of [['Docs', 'docs'], ['docs', '보관']] as const) {
      const before = files({ [`${from}/a.md`]: doc('a') });
      const { operations, folders, conflicts } = await vc.prepareMerge(host, { base: await vc.scan(host), before, after: files({ [`${to}/a.md`]: doc('a') }) });
      expect([conflicts, folders]).toEqual([[], [{ from, to }]]);
      expect(await vc.apply(host, operations, folders)).toMatchObject({ ok: true });
      expect(await vc.recover(host, operations, folders)).toMatchObject({ ok: true });
      expect([await readdir(root), (await readdir(join(root, to))).sort()]).toEqual([[to], ['.숨김', 'a.md', '빈 폴더']]);
    }
  } finally {
    await provider.dispose?.();
    await rm(root, { recursive: true, force: true });
  }
});

describe('반영하다 꺼지면', () => {
  const mine = { ...moved(BASE, '기획', '보관'), '보관/a.md': doc('a', ' 내가'), '자료/d.md': doc('d', ' 내가'), '새.md': '새 글' };
  /** n번 고친 뒤 꺼진 폴더 */
  async function cut(dieAfter: number, folders: boolean) {
    const base = await vc.scan(memoryHost(BASE).host);
    const { host, contents } = memoryHost(BASE, { dieAfter });
    const prepared: PreparedMerge = await vc.prepareMerge(host, { base, before: files(BASE), after: files(mine) });
    if (!folders) prepared.folders = [];
    const isDone = await Promise.race([vc.apply(host, prepared.operations, prepared.folders).then(() => true), new Promise((resolve) => setTimeout(() => resolve(false), 5))]);
    return { prepared, left: contents(), isDone };
  }

  it('어디서 꺼졌든 마저 한다. 두 번 해도 같다', async () => {
    for (const folders of [true, false]) {
      let isDone: unknown = false;
      for (let n = 0; !isDone; n += 1) {
        const world = await cut(n, folders);
        isDone = world.isDone;
        const { host, contents } = memoryHost(world.left);
        for (let i = 0; i < 2; i += 1) expect(await vc.recover(host, world.prepared.operations, world.prepared.folders)).toMatchObject({ ok: true });
        expect(contents()).toEqual(sorted(mine));
      }
    }
  });

  it('그사이 사람이 다른 줄을 고쳤으면 합치고, 같은 줄이면 그것만 두고 모두 되돌린다', async () => {
    const { prepared, left } = await cut(2, true);
    const other = memoryHost({ ...left, '자료/d.md': `${doc('d')}\n사람이` });
    expect(await vc.recover(other.host, prepared.operations, prepared.folders)).toMatchObject({ ok: true });
    expect(other.contents()).toEqual(sorted({ ...mine, '자료/d.md': `${doc('d', ' 내가')}\n사람이` }));

    const same = memoryHost({ ...left, '자료/d.md': doc('d', ' 사람이') });
    expect(await vc.recover(same.host, prepared.operations, prepared.folders)).toMatchObject({ ok: false, conflicts: ['자료/d.md'] });
    expect(same.contents()).toEqual(sorted({ ...BASE, '자료/d.md': doc('d', ' 사람이') }));
  });

  it('언제 꺼지고 그 뒤 어느 파일을 고쳐도, 사람이 고친 것은 덮어쓰지 않는다', async () => {
    for (const folders of [true, false]) {
      let isDone: unknown = false;
      for (let n = 0; !isDone; n += 1) {
        const world = await cut(n, folders);
        isDone = world.isDone;
        for (const [path, content] of Object.entries(world.left)) {
          for (const edited of [`${content as string}\n사람이`, `사람이 새로 씀`]) {
            const { host, contents } = memoryHost({ ...world.left, [path]: edited });
            await vc.recover(host, world.prepared.operations, world.prepared.folders);
            const kept = Object.values(contents()).filter((text) => (text as string).includes('사람이'));
            expect(kept, `${n}번 고친 뒤 ${path}`).toHaveLength(1);
          }
        }
      }
    }
  });
});

/** 어느 파일이 어디로 갔는지 아는 채로 마구 고친다 */
interface Known {
  path: string;
  lines: string[];
}
const LINES = 14;
function shake(random: ReturnType<typeof seeded>, who: string, start: ReadonlyMap<string, Known>, count: number) {
  const { below, chance } = random;
  const now = new Map([...start].map(([id, { path, lines }]) => [id, { path, lines: [...lines] }]));
  const has = (path: string) => [...now.values()].some((file) => file.path === path || file.path.startsWith(`${path}/`));
  const folders = () => [...new Set([...now.values()].flatMap(({ path }) => path.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))))];
  const pick = <T>(items: readonly T[]) => items[below(items.length)]!;
  let hasMoved = false;
  for (let i = 0; i < count; i += 1) {
    const id = pick([...now.keys(), '']);
    const file = now.get(id);
    const kind = below(10);
    if (!file) continue;
    if (kind < 4) file.lines[below(LINES)] = `${who}${i} 고침`;
    else if (kind === 4) now.delete(id);
    else if (kind === 5) {
      const path = `${pick(folders())}/${who}${i}.md`;
      now.set(`${who}${i}`, { path, lines: Array.from({ length: LINES }, (_, line) => `${who}${i} 새 ${line}`) });
    } else if (kind === 6) {
      const to = `${pick(folders())}/${chance(0.5) ? file.path.split('/').at(-1)! : `${who}${i}-이름.md`}`;
      if (!has(to)) [file.path, hasMoved] = [to, true];
    } else {
      const from = pick(folders());
      const to = chance(0.4) ? `${who}${i}` : `${pick(folders())}/${chance(0.5) ? from.split('/').at(-1)! : `${who}${i}`}`;
      if (has(to) || to.startsWith(`${from}/`)) continue;
      hasMoved = true;
      for (const one of now.values()) if (one.path.startsWith(`${from}/`)) one.path = `${to}${one.path.slice(from.length)}`;
    }
  }
  return { now, hasMoved };
}
const treeOf = (known: ReadonlyMap<string, Known>): Tree => Object.fromEntries([...known.values()].map(({ path, lines }) => [path, lines.join('\n')]));

export async function randomMerge(seed: number): Promise<{ problems: string[]; merged: boolean }> {
  const random = seeded(seed);
  const { below, chance } = random;
  const problems: string[] = [];
  const start = new Map<string, Known>();
  const hasTwins = chance(0.3);
  for (const [i, folder] of ['가', '가/나', '가/나/다', '라', '라/마'].entries()) {
    for (let n = 0; n < 1 + below(3); n += 1) start.set(`f${i}${n}`, { path: `${folder}/f${n}.md`, lines: Array.from({ length: LINES }, (_, line) => (hasTwins && n === 0 ? `틀 ${line}` : `f${i}${n} ${line}`)) });
  }
  const mine = shake(random, '나', start, below(5));
  const theirs = shake(random, '남', start, below(5));
  const [base, my, their] = [treeOf(start), treeOf(mine.now), treeOf(theirs.now)];

  const engine = createVersionControl();
  const scanned = await engine.scan(memoryHost(base).host);
  const { host, contents } = memoryHost(their, { dieAfter: chance(0.4) ? below(6) : Infinity });
  const { operations, conflicts, folders } = await engine.prepareMerge(host, { base: scanned, before: files(base), after: files(my) });
  const isSame = (a: Tree, b: Tree) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  if (conflicts.length > 0) {
    if (isSame(base, my) || isSame(base, their)) problems.push(`한쪽만 고쳤는데 겹쳤다: ${conflicts.map(({ path }) => path).join(', ')}`);
    if (!isSame(contents(), their)) problems.push('겹쳤는데 원본을 고쳤다');
    return { problems, merged: false };
  }
  const applied = await Promise.race([engine.apply(host, operations, folders), new Promise<null>((resolve) => setTimeout(() => resolve(null), 3))]);
  if (applied && !applied.ok) problems.push(`반영하지 못했다: ${applied.error}`);
  const after = memoryHost(contents());
  const recovered = await engine.recover(after.host, operations, folders);
  if (!recovered.ok) problems.push(`되살리지 못했다: ${recovered.error} ${recovered.conflicts.join(', ')}`);
  const result = after.contents() as Record<string, string>;
  if (isSame(base, my) && !isSame(result, their)) problems.push('내가 고친 것이 없는데 달라졌다');
  if (isSame(base, their) && !isSame(result, my)) problems.push('상대가 고친 것이 없는데 내 것과 다르다');

  // 고친 줄은 하나도 잃지 않고, 옮긴 쪽이 정한 자리에 한 번만 있다
  let count = 0;
  for (const id of new Set([...start.keys(), ...mine.now.keys(), ...theirs.now.keys()])) {
    const [first, a, b] = [start.get(id), mine.now.get(id), theirs.now.get(id)];
    if (first && (!a || !b)) {
      const other = a ?? b;
      if (!hasTwins && other && (other.path !== first.path || other.lines.join() !== first.lines.join())) problems.push(`${id}: 한쪽이 지우고 한쪽이 고쳤는데 묻지 않았다`);
      continue;
    }
    count += 1;
    const edits = [a, b].flatMap((file) => file?.lines.filter((line) => /고침|새/.test(line)) ?? []);
    const paths = new Set(edits.map((line) => Object.keys(result).filter((path) => result[path]!.split('\n').includes(line)).join()));
    if (edits.length > 0 && (paths.size !== 1 || [...paths][0]!.includes(','))) problems.push(`${id}: 고친 줄이 없거나 흩어졌다: ${[...paths].join(' | ')}`);
    const wanted = !mine.hasMoved ? (b ?? a)! : !theirs.hasMoved ? (a ?? b)! : null;
    // 새 파일은 다른 쪽이 옮긴 폴더를 따라갈 수 있다
    if (first && wanted && edits.length > 0 && !paths.has(wanted.path)) problems.push(`${id}: ${wanted.path}에 있어야 하는데 ${[...paths].join()}에 있다`);
  }
  if (Object.keys(result).length !== count) problems.push(`파일이 ${count}개여야 하는데 ${Object.keys(result).length}개다`);
  return { problems, merged: true };
}

it('마구 옮기고 고쳐도 잃거나 엉뚱한 곳에 넣지 않는다', async () => {
  let merged = 0;
  const from = Number(process.env.FROM ?? 1);
  for (let seed = from; seed < from + Number(process.env.SEEDS ?? 600); seed += 1) {
    const world = await randomMerge(seed);
    expect(world.problems, `씨앗 ${seed}`).toEqual([]);
    merged += world.merged ? 1 : 0;
  }
  // 늘 묻기만 하면 시험이 되지 않는다
  expect(merged).toBeGreaterThan(Number(process.env.SEEDS ?? 600) / 3);
});
