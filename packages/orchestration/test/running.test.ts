import { describe, expect, it } from 'vitest';
import { PlanError, StepError } from '../src/index';
import { sleep, statuses, step, stepOf, world } from './kit';

const fail = () => {
  throw new StepError('rate_limited', '요청이 많습니다', { retryAfter: 3 });
};

describe('차례', () => {
  it('앞의 것이 끝나는 대로 시작한다. 관계없는 느린 일을 기다리지 않는다', async () => {
    const { start, events } = world({ slow: () => sleep(200), fast: () => sleep(5) });
    await start([step('slow'), step('fast'), step('next', ['fast'])]).done;
    const at = (id: string, to: string) => events.findIndex((event) => event.type === 'step' && event.stepId === id && event.to === to);
    expect(at('next', 'done')).toBeLessThan(at('slow', 'done'));
  });

  it('앞의 결과를 적은 차례대로 받는다', async () => {
    const { start } = world({ a: () => ({ n: 1 }), b: () => sleep(5).then(() => 2), sum: ({ before }) => before.map(({ stepId, result }) => [stepId, result]) });
    const state = await start([step('a'), step('b'), step('sum', ['b', 'a'])]).done;
    expect(stepOf(state, 'sum').result).toEqual([['b', 2], ['a', { n: 1 }]]);
  });

  it('정한 수보다 많이 돌지 않는다', async () => {
    const jobs = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`s${i}`, () => sleep(5)]));
    const { start, most } = world(jobs);
    expect((await start(Object.keys(jobs).map((id) => step(id)), { maxRunning: 3 }).done).status).toBe('done');
    expect(most()).toBe(3);
  });

  it('자리를 내놓고 기다리는 동안 다른 일이 돈다. 모두 딸린 일을 기다려도 막히지 않는다', async () => {
    const { start, events } = world({ a: (_, { rest }) => rest(() => sleep(20)), b: (_, { rest }) => rest(() => sleep(20)) });
    expect((await start([step('a'), step('b'), step('c')], { maxRunning: 1 }).done).status).toBe('done');
    const done = events.flatMap((event) => (event.type === 'step' && event.to === 'done' ? [event.stepId] : []));
    expect(done[0]).toBe('c');
  });

  it('조건에 맞는 쪽만 하고, 갈라진 길은 다시 모인다', async () => {
    const { start, started } = world({ check: () => ({ verdict: '고치기' }) });
    const state = await start([
      step('check'),
      step('fix', ['check'], { when: { step: 'check', field: 'verdict', is: '고치기' } }),
      step('pass', ['check'], { when: { step: 'check', field: 'verdict', isNot: '고치기' } }),
      step('after-pass', ['pass']),
      step('join', ['fix', 'after-pass']),
    ]).done;
    expect(state.status).toBe('done');
    expect(statuses(state)).toEqual({ check: 'done', fix: 'done', pass: 'bypassed', 'after-pass': 'bypassed', join: 'done' });
    expect(started).toEqual(['check', 'fix', 'join']);
  });
});

describe('실패', () => {
  it('실패한 일의 뒤는 하지 않고 관계없는 일은 끝까지 한다. 모두 됐다고 하지 않는다', async () => {
    const { start, started } = world({ a: fail });
    const state = await start([step('a'), step('b', ['a']), step('c', ['b']), step('other'), step('more', ['other'])]).done;
    expect(state.status).toBe('partial');
    expect(statuses(state)).toEqual({ a: 'failed', b: 'blocked', c: 'blocked', other: 'done', more: 'done' });
    expect(stepOf(state, 'a').failure).toEqual({ code: 'rate_limited', message: '요청이 많습니다', detail: { retryAfter: 3 } });
    expect(started).not.toContain('b');
  });

  it('된 것만 모아 정리해도 전체는 일부만 된 것이다', async () => {
    const { start } = world({ a: fail, sum: ({ before }) => before.map(({ status }) => status) });
    const state = await start([step('a'), step('b'), step('sum', ['a', 'b'], { evenIfFailed: true })]).done;
    expect(stepOf(state, 'sum').result).toEqual(['failed', 'done']);
    expect(state.status).toBe('partial');
  });

  it('마지막 정리가 실패하면 됐다고 하지 않는다', async () => {
    expect((await world({ sum: fail }).start([step('a'), step('sum', ['a'])]).done).status).toBe('partial');
    expect((await world({ a: fail }).start([step('a')]).done).status).toBe('failed');
  });

  it('저장할 수 없는 결과는 실패다', async () => {
    const state = await world({ a: () => new Map() }).start([step('a')]).done;
    expect(stepOf(state, 'a').failure?.code).toBe('bad_result');
  });

  it('듣는 쪽이 던져도 일은 끝난다', async () => {
    const state = await world({}, { onEvent: () => fail() }).start([step('a')]).done;
    expect(state.status).toBe('done');
  });
});

describe('그만두기', () => {
  it('시작하기 전인 일을 그만두면 하지 않는다', async () => {
    const { start, started } = world({ a: () => sleep(20) });
    const run = start([step('a'), step('b', ['a']), step('c', ['b'])]);
    expect(run.cancelStep('b')).toBe(true);
    const state = await run.done;
    expect(statuses(state)).toEqual({ a: 'done', b: 'cancelled', c: 'blocked' });
    expect(started).toEqual(['a']);
    expect(run.cancelStep('a')).toBe(false);
  });

  it('도는 일을 그만두면 그 뒤만 하지 않는다', async () => {
    const { start } = world({ a: (_, { signal }) => sleep(5_000, signal), other: () => sleep(20) });
    const run = start([step('a'), step('b', ['a']), step('other')]);
    await sleep(5);
    run.cancelStep('a');
    expect(statuses(await run.done)).toEqual({ a: 'cancelled', b: 'blocked', other: 'done' });
  });

  it('자리를 기다리던 일을 그만둬도 자리가 새지 않는다', async () => {
    const { start } = world({ a: () => sleep(20), b: () => sleep(20) });
    const run = start([step('a'), step('b'), step('c'), step('d')], { maxRunning: 2 });
    await sleep(2);
    expect(stepOf(run.state(), 'c').waitingFor).toEqual({ what: 'seat', steps: [] });
    run.cancelStep('c');
    expect(statuses(await run.done)).toMatchObject({ c: 'cancelled', d: 'done' });
  });

  it('모두 그만두면 곧바로 모두 멈춘다', async () => {
    const { start, started } = world({ a: (_, { signal }) => sleep(5_000, signal) });
    const run = start([step('a'), step('b', ['a']), step('c')], { maxRunning: 1 });
    await sleep(5);
    run.cancel();
    const state = await run.done;
    expect(state.status).toBe('cancelled');
    expect(statuses(state)).toEqual({ a: 'cancelled', b: 'cancelled', c: 'cancelled' });
    expect(started).toEqual(['a']);
  });

  it('시작하자마자 그만둬도 끝난다', async () => {
    const run = world().start([step('a')]);
    run.cancel();
    expect((await run.done).status).toBe('cancelled');
  });

  it('멈추라는데 듣지 않는 일은 정한 시간까지만 기다린다', async () => {
    const { start, events } = world({ a: () => sleep(1_000) }, { stopGraceMs: 20 });
    const run = start([step('a')]);
    await sleep(5);
    const from = Date.now();
    run.cancel();
    expect((await run.done).status).toBe('cancelled');
    expect(Date.now() - from).toBeLessThan(500);
    expect(events.some(({ type }) => type === 'overdue')).toBe(true);
  });

  it('멈추기는 하던 것을 끝내고, 나중에 이어서 한다', async () => {
    const { orchestration, start, started } = world({ a: () => sleep(10) });
    const run = start([step('a'), step('b', ['a'])]);
    await sleep(2);
    run.stop();
    const state = await run.done;
    expect([state.status, statuses(state)]).toEqual(['stopped', { a: 'done', b: 'waiting' }]);
    expect((await orchestration.resume(state).done).status).toBe('done');
    expect(started).toEqual(['a', 'b']);
  });

  it('도는 것과 같은 이름으로 또 시작하지 않는다', async () => {
    const { start } = world({ a: () => sleep(5) });
    const run = start([step('a')]);
    expect(() => start([step('a')])).toThrow(/이미 돌고/);
    await run.done;
    expect((await start([step('a')]).done).status).toBe('done');
  });
});

describe('한도', () => {
  const eat = async (_: unknown, { spend, signal }: { spend: (amounts: Record<string, number>) => void; signal: AbortSignal }) => {
    for (let i = 0; i < 20; i += 1) {
      spend({ tokens: 100 });
      await sleep(1, signal);
    }
  };

  it('전체 한도를 넘으면 도는 것을 멈추고 새로 시작하지 않는다', async () => {
    const { start, started } = world({ a: eat });
    const state = await start([step('a'), step('b', ['a'], { evenIfFailed: true })], { limits: { spend: { tokens: 250 } } }).done;
    expect(state).toMatchObject({ status: 'stopped', failure: { code: 'over_limit' }, spent: { tokens: 300 } });
    expect(started).toEqual(['a']);
  });

  it('한도를 딱 맞게 쓰면 된 것이고, 남은 일이 있으면 시작하지 않는다', async () => {
    const jobs = { a: (_: unknown, { spend }: { spend: (amounts: Record<string, number>) => void }) => spend({ calls: 1 }) };
    expect((await world(jobs).start([step('a')], { limits: { spend: { calls: 1 } } }).done).status).toBe('done');
    const { orchestration, start } = world(jobs);
    const state = await start([step('a'), step('b', ['a'])], { limits: { spend: { calls: 1 } } }).done;
    expect([state.status, statuses(state)]).toEqual(['stopped', { a: 'done', b: 'waiting' }]);
    expect((await orchestration.resume(state, { limits: { spend: { calls: 5 } } }).done).status).toBe('done');
  });

  it('일 하나의 한도는 그 일만 멈춘다', async () => {
    const state = await world({ a: eat }).start([step('a', [], { limits: { spend: { tokens: 150 } } }), step('b')]).done;
    expect(statuses(state)).toEqual({ a: 'failed', b: 'done' });
    expect(stepOf(state, 'a').failure?.code).toBe('over_limit');
  });

  it('시간 한도를 지킨다. 자리를 내놓고 기다린 시간은 세지 않는다', async () => {
    const { start } = world({ a: (_, { signal }) => sleep(5_000, signal), b: (_, { rest }) => rest(() => sleep(80)) });
    const from = Date.now();
    const state = await start([step('a', [], { limits: { timeMs: 30 } }), step('b', [], { limits: { timeMs: 30 } })]).done;
    expect(Date.now() - from).toBeLessThan(1_000);
    expect(statuses(state)).toEqual({ a: 'failed', b: 'done' });
  });

  it('전체 시간 한도를 지킨다', async () => {
    const { start } = world({ a: (_, { signal }) => sleep(5_000, signal) });
    expect(await start([step('a')], { limits: { timeMs: 30 } }).done).toMatchObject({ status: 'stopped', failure: { code: 'over_limit' } });
  });
});

describe('도중에 일 더하기', () => {
  it('더한 일이 끝난 뒤에 정리한다', async () => {
    const { start, started } = world({ plan: (_, { add }) => add([step('x'), step('y', ['x'])], { before: ['sum'] }), x: () => sleep(5) });
    const state = await start([step('plan'), step('sum', ['plan'])]).done;
    expect(started).toEqual(['plan', 'x', 'y', 'sum']);
    expect(stepOf(state, 'x').addedBy).toBe('plan');
  });

  it('틀린 것을 더하면 거절하고 하던 일은 계속한다', async () => {
    const codes: string[] = [];
    const attempt = (work: () => void) => {
      try {
        work();
      } catch (error) {
        codes.push(...(error as PlanError).issues.map(({ code }) => code));
      }
    };
    const { start } = world({
      a: (_, { add }) => {
        attempt(() => add([step('z', ['none'])]));
        attempt(() => add([step('z')], { before: ['a'] }));
        attempt(() => add([step('z', ['b'])], { before: ['b'] }));
      },
    });
    const state = await start([step('a'), step('b', ['a'])]).done;
    expect(codes).toEqual(['unknown_step', 'already_started', 'cycle']);
    expect(statuses(state)).toEqual({ a: 'done', b: 'done' });
  });
});
