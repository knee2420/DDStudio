import { describe, expect, it } from 'vitest';
import { createMemoryFolder } from '../dev/memoryFolder';
import { createOrchestration, type RunState, type StepSpec } from '../src/index';
import { edit, sleep, statuses, step, stepOf, world } from './kit';
import { crashWorld, randomFrom } from './crash';

describe('이어 하기', () => {
  it('끝난 일은 다시 하지 않고, 하던 일은 처음부터 다시 한다. 두 번 하면 안 되는 일은 남긴다', async () => {
    const saved: RunState[] = [];
    const slow = { b: () => sleep(5_000), pay: () => sleep(5_000) };
    const steps = [step('a'), step('b', ['a']), step('pay', ['a'], { once: true }), step('c', ['b']), step('d', ['pay'])];
    void world(slow, { save: async (state) => void saved.push(state) }).start(steps);
    await sleep(20);
    const { orchestration, started } = world({ b: ({ attempt }) => attempt });
    const state = await orchestration.resume(JSON.parse(JSON.stringify(saved.at(-1))) as RunState).done;
    expect(started).toEqual(['b', 'c']);
    expect(statuses(state)).toEqual({ a: 'done', b: 'done', pay: 'failed', c: 'done', d: 'blocked' });
    expect(stepOf(state, 'pay').failure?.code).toBe('interrupted');
    expect(stepOf(state, 'b').result).toBe(2);
  });

  it('안 된 일을 다시 하면 그 결과를 쓰는 일도 모두 다시 한다', async () => {
    let works = false;
    const { orchestration, start, started } = world({
      a: () => {
        if (!works) throw new Error('안 됨');
        return 'A';
      },
      sum: ({ before }) => before.map(({ result }) => result ?? null),
    });
    const first = await start([step('a'), step('b'), step('next', ['a']), step('sum', ['a', 'b'], { evenIfFailed: true })]).done;
    expect(stepOf(first, 'sum').result).toEqual([null, 'b']);
    works = true;
    started.length = 0;
    const second = await orchestration.resume(first, { again: ['a'] }).done;
    expect(second.status).toBe('done');
    expect(started.sort()).toEqual(['a', 'next', 'sum']);
    expect(stepOf(second, 'sum').result).toEqual(['A', 'b']);
  });

  it('다시 하는 일이 전에 더한 것을 또 더해도 두 번 하지 않는다', async () => {
    const saved: RunState[] = [];
    const add = (last: () => Promise<void>) => async (_: unknown, context: { add: (steps: StepSpec[], options?: { before?: string[] }) => void }) => {
      context.add([step('x')], { before: ['sum'] });
      context.add([step('y')], { before: ['x', 'sum'] });
      await last();
    };
    const steps = [step('plan'), step('sum', ['plan'])];
    void world({ plan: add(() => sleep(5_000)) }, { save: async (state) => void saved.push(state) }).start(steps);
    await sleep(20);
    const { orchestration, started } = world({ plan: add(async () => {}) });
    expect((await orchestration.resume(saved.at(-1)!).done).status).toBe('done');
    expect(started).toEqual(['plan', 'sum']);
  });

  it('합친 직후 꺼져도 두 번 합치지 않는다', async () => {
    const folder = createMemoryFolder({ '글.md': '가' });
    const saved: RunState[] = [];
    const { merge } = folder.workspaces;
    const workspaces = { ...folder.workspaces, merge: async (id: string) => (await merge(id), new Promise<never>(() => {})) };
    void world({ a: ({ workspaceId }) => folder.in(workspaceId).write('글.md', 'A') }, { workspaces, save: async (state) => void saved.push(state) }).start([step('a', [], { writes: edit('글.md') })]);
    await sleep(30);
    expect(statuses(saved.at(-1)!)).toEqual({ a: 'merging' });
    const { orchestration, started } = world({}, { workspaces: folder.workspaces });
    const state = await orchestration.resume(saved.at(-1)!).done;
    expect([state.status, started, folder.merges.get('a'), folder.files(), folder.spaces()]).toEqual(['done', [], 1, { '글.md': 'A' }, []]);
  });

  it('합치던 도중 꺼진 일은 켜자마자 그만둬도, 이미 합쳐졌으면 됐다고 적는다', async () => {
    const folder = createMemoryFolder({ '글.md': '가' });
    const saved: RunState[] = [];
    const { merge } = folder.workspaces;
    const workspaces = { ...folder.workspaces, merge: async (id: string) => (await merge(id), new Promise<never>(() => {})) };
    void world({ a: ({ workspaceId }) => folder.in(workspaceId).write('글.md', 'A') }, { workspaces, save: async (state) => void saved.push(state) }).start([step('a', [], { writes: edit('글.md') }), step('b', ['a'])]);
    await sleep(30);
    const run = world({}, { workspaces: folder.workspaces }).orchestration.resume(saved.at(-1)!);
    expect([run.cancelStep('a'), run.cancelStep('b')]).toEqual([false, true]);
    run.cancel();
    expect(statuses(await run.done)).toEqual({ a: 'done', b: 'cancelled' });
    expect([folder.files(), folder.spaces()]).toEqual([{ '글.md': 'A' }, []]);
  });

  it('겹쳐서 옛 작업 공간을 치운 직후 꺼져도 처음부터 다시 한다', async () => {
    const folder = createMemoryFolder({ '글.md': '가' });
    const saved: RunState[] = [];
    let isFirst = true;
    const write = ({ workspaceId }: { workspaceId: string | null }) => {
      folder.in(workspaceId).write('글.md', 'A');
      // 일하는 사이에 사람이 같은 줄을 고쳤다
      if (isFirst) folder.write('글.md', '사람');
      isFirst = false;
    };
    const { discard } = folder.workspaces;
    const workspaces = { ...folder.workspaces, discard: async (id: string) => (await discard(id), new Promise<never>(() => {})) };
    void world({ a: write }, { workspaces, save: async (state) => void saved.push(state) }).start([step('a', [], { writes: edit('글.md') })]);
    await sleep(30);
    expect(folder.spaces()).toEqual([]);
    const state = await world({ a: write }, { workspaces: folder.workspaces }).orchestration.resume(saved.at(-1)!).done;
    expect([statuses(state), folder.files()]).toEqual([{ a: 'done' }, { '글.md': 'A' }]);
  });

  it('저장하지 못하면 원본을 고치지 않고 멈춘다', async () => {
    const folder = createMemoryFolder({ '글.md': '가' });
    let count = 0;
    const { start } = world(
      { a: ({ workspaceId }) => folder.in(workspaceId).write('글.md', 'A') },
      {
        workspaces: folder.workspaces,
        save: async () => {
          if (++count > 3) throw new Error('디스크가 가득 찼습니다');
        },
      },
    );
    await expect(start([step('a', [], { writes: edit('글.md') }), step('b', ['a'])]).done).rejects.toThrow('디스크가 가득');
    expect(folder.files()).toEqual({ '글.md': '가' });
  });

  it('모르는 모양의 저장은 받지 않는다', () => {
    expect(() => createOrchestration({ run: async () => null }).resume({ v: 2 } as never)).toThrow(/모르는/);
  });
});

/** 되풀이할 수 있게 씨앗으로 만든 계획 200개. 실패, 취소, 겹침, 강제 종료를 섞는다. 거의 기다리는 일이라 50개씩 함께 돌린다 */
it.each([0, 1, 2, 3])('험한 시험 묶음 %i', async (batch) => {
  await Promise.all(
    Array.from({ length: 50 }, async (_, i) => {
      const seed = batch * 50 + i + 1;
      const problems = await crashWorld(randomFrom(seed));
      expect(problems, `씨앗 ${seed}`).toEqual([]);
    }),
  );
}, 60_000);
