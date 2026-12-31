import { describe, expect, it } from 'vitest';
import type { Conflict, OrchestrationOptions, StepContext, StepOrder } from '../src/index';
import { createMemoryFolder } from '../dev/memoryFolder';
import { edit, sleep, statuses, step, stepOf, whole, world } from './kit';

const TEXT = '가\n나\n다';
function folderWorld(jobs: (folder: ReturnType<typeof createMemoryFolder>) => Parameters<typeof world>[0], options: Partial<OrchestrationOptions> = {}) {
  const folder = createMemoryFolder({ '글/하나.md': TEXT, '글/둘.md': TEXT, '그림/표.md': TEXT });
  return { folder, ...world(jobs(folder), { workspaces: folder.workspaces, ...options }) };
}
const line = (text: string, at: number, to: string) => text.split('\n').map((old, i) => (i === at ? to : old)).join('\n');
/** 둘이 함께 돌게 조금 쉬었다가 한 줄을 고친다 */
const changeLine = (folder: ReturnType<typeof createMemoryFolder>, at: number, to: string, path = '글/하나.md') => async ({ workspaceId, attempt }: StepOrder) => {
  const space = folder.in(workspaceId);
  await sleep(10);
  space.write(path, line(space.read(path)!, at, `${to}${attempt}`));
};

describe('여럿이 함께 고치기', () => {
  it('같은 파일의 다른 곳은 함께 고치고 합친다', async () => {
    const { folder, start, most } = folderWorld((f) => ({ a: changeLine(f, 0, 'A'), b: changeLine(f, 2, 'B') }));
    const state = await start([step('a', [], { writes: edit('글') }), step('b', [], { writes: edit('글/하나.md') })]).done;
    expect(state.status).toBe('done');
    expect(most()).toBe(2);
    expect(folder.files()['글/하나.md']).toBe('A1\n나\nB1');
    expect(stepOf(state, 'a').changed).toEqual([{ type: 'write', path: '글/하나.md' }]);
    expect(folder.spaces()).toEqual([]);
  });

  it('같은 곳이면 늦은 쪽이 새 모습에서 한 번 다시 한다', async () => {
    const seen: Conflict[][] = [];
    const { folder, start } = folderWorld((f) => ({
      a: changeLine(f, 0, 'A'),
      b: async (order) => {
        seen.push(order.conflicts);
        if (order.attempt === 1) await sleep(10);
        expect(folder.in(order.workspaceId).read('글/하나.md')).toBe(order.attempt === 1 ? TEXT : 'A1\n나\n다');
        await changeLine(f, 0, 'B')(order);
      },
    }));
    const state = await start([step('a', [], { writes: edit('글') }), step('b', [], { writes: edit('글') })]).done;
    expect(state.status).toBe('done');
    expect(folder.files()['글/하나.md']).toBe('B2\n나\n다');
    expect(seen.map((conflicts) => conflicts.map(({ kind }) => kind))).toEqual([[], ['same-line']]);
    expect(folder.spaces()).toEqual([]);
  });

  it('뒤의 일은 앞이 합쳐진 모습에서 시작한다', async () => {
    const { folder, start } = folderWorld((f) => ({ a: changeLine(f, 0, 'A'), b: changeLine(f, 0, 'B') }));
    const state = await start([step('a', [], { writes: edit('글') }), step('b', ['a'], { writes: edit('글') })]).done;
    expect(stepOf(state, 'b').attempts).toBe(1);
    expect(folder.files()['글/하나.md']).toBe('B1\n나\n다');
  });

  it('사용자가 그사이 고친 것을 지킨다', async () => {
    const { folder, start } = folderWorld((f) => ({ a: changeLine(f, 0, 'A') }), { decideConflict: async () => 'drop' });
    const run = start([step('a', [], { writes: edit('글') })]);
    await sleep(3);
    folder.write('글/하나.md', '사람\n나\n다');
    const state = await run.done;
    expect(stepOf(state, 'a')).toMatchObject({ status: 'failed', failure: { code: 'conflict' }, conflicts: [{ path: '글/하나.md' }] });
    expect(folder.files()['글/하나.md']).toBe('사람\n나\n다');
    expect(folder.spaces()).toEqual([]);
  });

  it('겹친 것을 사람이 작업 공간에서 풀면 합친다. 기다리는 동안 다른 일은 계속한다', async () => {
    let answer = () => {};
    const { folder, start } = folderWorld((f) => ({ a: changeLine(f, 0, 'A') }), {
      decideConflict: ({ workspaceId }) =>
        new Promise((resolve) => {
          answer = () => {
            folder.in(workspaceId).write('글/하나.md', '사람\n나\n다');
            resolve('merge');
          };
        }),
    });
    const run = start([step('a', [], { writes: edit('글') }), step('b', [], {}), step('c', ['b'])], { maxRunning: 1 });
    await sleep(3);
    folder.write('글/하나.md', '사람\n나\n다');
    await sleep(30);
    expect(statuses(run.state())).toEqual({ a: 'conflict', b: 'done', c: 'done' });
    answer();
    expect((await run.done).status).toBe('done');
  });

  it('두 일이 같은 이름을 만들면 덮어쓰지 않는다', async () => {
    const make = (text: string) => async ({ workspaceId }: StepOrder) => {
      await sleep(5);
      folder.in(workspaceId).write('글/새글.md', text);
    };
    const { folder, start } = folderWorld(() => ({ a: make('A'), b: make('B') }));
    const state = await start([step('a', [], { writes: edit('글') }), step('b', [], { writes: edit('글') })], {}).done;
    // 다시 하면 이미 있는 것을 알고 고친다
    expect(state.steps.map(({ attempts }) => attempts).sort()).toEqual([1, 2]);
  });
});

describe('폴더', () => {
  it('폴더째 옮기는 일은 그 안을 고치는 일과 차례로 돈다', async () => {
    const { folder, start, events } = folderWorld((f) => ({
      edit: changeLine(f, 0, 'A'),
      move: ({ workspaceId }) => f.in(workspaceId).moveFolder('글', '보관'),
      other: changeLine(f, 0, 'C', '그림/표.md'),
    }));
    const state = await start([step('edit', [], { writes: edit('글') }), step('move', [], { writes: [...whole('글'), ...edit('보관')] }), step('other', [], { writes: edit('그림') })]).done;
    expect(state.status).toBe('done');
    expect(folder.files()).toEqual({ '그림/표.md': 'C1\n나\n다', '보관/하나.md': 'A1\n나\n다', '보관/둘.md': TEXT });
    expect(events).toContainEqual(expect.objectContaining({ type: 'waiting', stepId: 'move', for: 'area', steps: ['edit'] }));
  });

  it('큰 자리를 기다리는 일이 뒤에 온 작은 일에 계속 밀리지 않는다', async () => {
    const { start, started } = folderWorld(() => ({ a: () => sleep(10) }));
    await start([step('a', [], { writes: edit('글') }), step('move', [], { writes: whole('글') }), step('b', [], { writes: edit('글') }), step('c', [], { writes: edit('그림') })]).done;
    expect(started.indexOf('move')).toBeLessThan(started.indexOf('b'));
    expect(started.indexOf('c')).toBeLessThan(started.indexOf('move'));
  });

  it('맡지 않은 곳을 고치거나 폴더째 옮기면 하나도 합치지 않는다', async () => {
    const before = createMemoryFolder({ '글/하나.md': TEXT, '글/둘.md': TEXT, '그림/표.md': TEXT }).files();
    const { folder, start } = folderWorld((f) => ({
      a: ({ workspaceId }) => (f.in(workspaceId).write('글/하나.md', 'x'), f.in(workspaceId).write('그림/표.md', 'x')),
      b: ({ workspaceId }) => f.in(workspaceId).moveFolder('글', '보관'),
    }));
    const state = await start([step('a', [], { writes: edit('글') }), step('b', [], { writes: edit('글', '보관') })]).done;
    expect(state.steps.map(({ failure }) => failure?.code)).toEqual(['out_of_area', 'out_of_area']);
    expect(folder.files()).toEqual(before);
    expect(folder.spaces()).toEqual([]);
  });
});

describe('자리 넓히기', () => {
  const widened = (areas: ReturnType<typeof edit>, out: unknown[]) => async (_: StepOrder, { widen }: StepContext) => {
    await sleep(5);
    out.push(await widen(areas));
  };

  it('허락받으면 넓힌 곳까지 합친다. 허락하는 쪽이 없으면 거절한다', async () => {
    const out: unknown[] = [];
    const job = (f: ReturnType<typeof createMemoryFolder>) => ({
      a: async (order: StepOrder, context: StepContext) => {
        await widened(edit('그림'), out)(order, context);
        if ((out.at(-1) as { ok: boolean }).ok) await changeLine(f, 0, 'A', '그림/표.md')(order);
      },
    });
    const steps = [step('a', [], { writes: edit('글') })];
    const yes = folderWorld(job, { allowWiden: async () => true });
    expect(stepOf(await yes.start(steps).done, 'a').writes).toEqual(edit('글', '그림'));
    expect(yes.folder.files()['그림/표.md']).toBe('A1\n나\n다');
    await folderWorld(job).start(steps).done;
    expect(out).toEqual([{ ok: true }, { ok: false, reason: 'denied' }]);
  });

  it('서로의 자리를 기다리게 되면 늦은 쪽을 거절해 멈추지 않는다', async () => {
    const out: unknown[] = [];
    const { start } = folderWorld(() => ({ a: widened(whole('그림') as never, out), b: widened(whole('글') as never, out) }), { allowWiden: async () => true });
    const state = await start([step('a', [], { writes: edit('글') }), step('b', [], { writes: edit('그림') })], { maxRunning: 2 }).done;
    expect(state.status).toBe('done');
    expect(out).toContainEqual({ ok: false, reason: 'deadlock' });
    expect(out).toContainEqual({ ok: true });
  });

  it('자리가 하나뿐이어도, 자리를 쥔 일이 끝나기를 기다릴 수 있다', async () => {
    const out: unknown[] = [];
    const { start } = folderWorld(() => ({ a: widened(whole('그림') as never, out), b: (_, { rest }) => rest(() => sleep(30)) }), { allowWiden: async () => true });
    const state = await start([step('b', [], { writes: edit('그림') }), step('a', [], { writes: edit('글') })], { maxRunning: 1 }).done;
    expect([state.status, out]).toEqual(['done', [{ ok: true }]]);
  });

  it('읽기만 하는 일은 고칠 자리를 얻지 못한다', async () => {
    const out: unknown[] = [];
    await folderWorld(() => ({ a: widened(edit('글'), out) }), { allowWiden: async () => true }).start([step('a')]).done;
    expect(out).toEqual([{ ok: false, reason: 'read_only' }]);
  });
});

it('그만두면 고치던 것을 버린다. 합치기를 기다리던 것도 버린다', async () => {
  const { folder, start } = folderWorld((f) => ({ a: changeLine(f, 0, 'A'), b: changeLine(f, 2, 'B') }));
  const slow = folder.workspaces.changes;
  folder.workspaces.changes = async (id) => (await sleep(30), slow(id));
  const run = start([step('a', [], { writes: edit('글') }), step('b', [], { writes: edit('글') })]);
  await sleep(25);
  expect(statuses(run.state())).toEqual({ a: 'merging', b: 'merging' });
  run.cancel();
  expect(statuses(await run.done)).toEqual({ a: 'cancelled', b: 'cancelled' });
  expect(folder.files()['글/하나.md']).toBe(TEXT);
  expect(folder.spaces()).toEqual([]);
});
