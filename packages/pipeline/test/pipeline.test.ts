import { describe, expect, it, vi } from 'vitest';
import { createPipeline, TimeoutError, type Around, type AroundInfo, type Stage } from '../src/index';

interface Log {
  log: string[];
}
const step = (name: string, more: Partial<Stage<Log>> = {}): Stage<Log> => ({ name, run: ({ log }: Log) => void log.push(name), ...more }) as Stage<Log>;
const start = (): Log => ({ log: [] });
const order = (stages: Stage<Log>[]) => createPipeline({ name: '시험', stages }).stages().map(({ name }) => name).join(' ');
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('순서', () => {
  it('자리를 적지 않으면 더한 순서대로, 적으면 가리킨 단계 바로 옆에 선다', () => {
    expect(order([step('가'), step('나'), step('다')])).toBe('가 나 다');
    expect(order([step('가'), step('나'), step('다'), step('x', { before: '나' })])).toBe('가 x 나 다');
    expect(order([step('가'), step('나'), step('다'), step('x', { after: '가' })])).toBe('가 x 나 다');
  });
  it('같은 곳에 여럿이 끼어들면 더한 순서를 지킨다', () => {
    expect(order([step('가'), step('나'), step('x', { after: '가' }), step('y', { after: '가' })])).toBe('가 x y 나');
    expect(order([step('가'), step('나'), step('x', { before: '나' }), step('y', { before: '나' })])).toBe('가 x y 나');
  });
  it('나중에 더할 단계나 끼어든 단계도 가리킬 수 있다', () => {
    expect(order([step('x', { after: 'y' }), step('y', { after: '가' }), step('가'), step('나')])).toBe('가 y x 나');
  });
  it('자리가 어긋나면 까닭을 말한다', () => {
    expect(() => order([step('가', { after: '없음' })])).toThrow('「없음」');
    expect(() => order([step('가', { after: '나' }), step('나', { after: '가' })])).toThrow('서로를 가리켜');
    expect(() => order([step('가'), step('나'), step('x', { before: '가', after: '나' })])).toThrow('둘 자리가 없습니다');
    expect(() => order([step('가'), step('가')])).toThrow('같은 이름');
  });
  it('더한 단계를 뺄 수 있고, 이미 시작한 실행은 그대로다', async () => {
    const pipeline = createPipeline<Log>({ name: '시험' });
    let remove = () => {};
    pipeline.use({ name: '가', run: () => remove() });
    remove = pipeline.use(step('나'));
    const context = start();
    await pipeline.run(context);
    expect(context.log).toEqual(['나']);
    expect(pipeline.stages().map(({ name }) => name)).toEqual(['가']);
  });
});

describe('실행', () => {
  it('감싸는 단계는 뒤의 단계가 끝난 뒤에 이어서 일한다', async () => {
    const context = start();
    const outcome = await createPipeline<Log>({
      name: '시험',
      stages: [step('가'), { name: '감쌈', wrap: async ({ log }, next) => { log.push('('); await next(); log.push(')'); } }, step('나'), step('다')],
    }).run(context);
    expect(context.log).toEqual(['가', '(', '나', '다', ')']);
    expect(outcome).toMatchObject({ status: 'done', completed: ['가', '나', '다'], skipped: [] });
  });
  it('조건이 맞지 않는 단계는 차례가 왔을 때 건너뛴다', async () => {
    const outcome = await createPipeline<Log>({ name: '시험', stages: [step('가'), step('나', { when: ({ log }) => !log.includes('가') }), step('다')] }).run(start());
    expect(outcome).toMatchObject({ status: 'done', completed: ['가', '다'], skipped: ['나'] });
  });
  it('stop을 부르거나 next를 부르지 않으면 실패 없이 끝난다', async () => {
    const stopping = createPipeline<Log>({ name: '시험', stages: [{ name: '가', run: (_, { stop }) => stop('이미 있음') }, step('나')] });
    expect(await stopping.run(start())).toMatchObject({ status: 'stopped', stage: '가', reason: '이미 있음', completed: ['가'] });
    await expect(stopping.runOrThrow(start())).resolves.toBeUndefined();
    expect(await createPipeline<Log>({ name: '시험', stages: [{ name: '막음', wrap: () => {} }, step('나')] }).run(start())).toMatchObject({ status: 'stopped', stage: '막음', completed: [] });
  });
  it('실패한 단계를 알려 주고, 거기서부터 다시 하면 앞의 것은 되풀이하지 않는다', async () => {
    let broken = true;
    const error = new Error('끊김');
    const pipeline = createPipeline<Log>({
      name: '시험',
      stages: [{ name: '감쌈', wrap: async ({ log }, next) => (log.push('감쌈'), next()) }, step('가'), { name: '나', run: ({ log }) => { if (broken) throw error; log.push('나'); } }, step('다')],
    });
    const context = start();
    const failed = await pipeline.run(context);
    expect(failed).toMatchObject({ status: 'failed', stage: '나', error, completed: ['가'] });
    await expect(pipeline.runOrThrow(start())).rejects.toBe(error);
    broken = false;
    if (failed.status !== 'failed') throw new Error();
    expect(await pipeline.run(context, { from: failed.stage })).toMatchObject({ status: 'done', completed: ['나', '다'], skipped: ['가'] });
    expect(context.log).toEqual(['감쌈', '가', '감쌈', '나', '다']);
    expect(await pipeline.run(start(), { from: '없음' }).catch((e: Error) => e.message)).toContain('「없음」');
  });
  it('감싸는 단계가 안의 실패를 받아 이어 갈 수 있다', async () => {
    const outcome = await createPipeline<Log>({
      name: '시험',
      stages: [{ name: '대신', wrap: ({ log }, next) => next().catch(() => void log.push('대신함')) }, { name: '가', run: () => Promise.reject(new Error('x')) }],
    }).run(start());
    expect(outcome).toMatchObject({ status: 'done', context: { log: ['대신함'] } });
  });
  it('next를 두 번 부르거나 기다리지 않으면 잘못을 알린다', async () => {
    const twice = createPipeline<Log>({ name: '시험', stages: [{ name: '두번', wrap: async (_, next) => (await next(), next()) }, step('가')] });
    expect(await twice.run(start())).toMatchObject({ status: 'failed', stage: '두번', error: { message: expect.stringContaining('두 번') } });
    const forgot = createPipeline<Log>({ name: '시험', stages: [{ name: '잊음', wrap: (_, next) => void next() }, { name: '가', run: () => wait(10) }] });
    expect(await forgot.run(start())).toMatchObject({ status: 'failed', stage: '잊음', error: { message: expect.stringContaining('await next()') } });
  });
  it('같은 pipeline을 동시에 돌려도 섞이지 않는다', async () => {
    const pipeline = createPipeline<Log & { stop: boolean }>({ name: '시험', stages: [{ name: '가', run: async ({ stop }, tools) => (await wait(5), stop && tools.stop('그만')) }, { name: '나', run: ({ log }) => void log.push('나') }] });
    const [a, b] = await Promise.all([pipeline.run({ log: [], stop: true }), pipeline.run({ log: [], stop: false })]);
    expect([a.status, b.status, b.context.log]).toEqual(['stopped', 'done', ['나']]);
  });
});

describe('취소, 시간 제한, 다시 하기', () => {
  it('취소하면 다음 단계로 가지 않고, 하던 단계에 신호가 간다', async () => {
    const abort = new AbortController();
    const seen = vi.fn();
    const outcome = createPipeline<Log>({
      name: '시험',
      stages: [{ name: '가', run: (_, { signal }) => new Promise<void>((resolve) => signal.addEventListener('abort', () => (seen(), resolve()))) }, step('나')],
    }).run(start(), { signal: abort.signal });
    abort.abort('그만');
    expect(await outcome).toMatchObject({ status: 'cancelled', error: '그만', completed: ['가'] });
    expect(seen).toHaveBeenCalledOnce();
  });
  it('시간을 넘기면 신호를 켜고 TimeoutError로 실패한다', async () => {
    let signal: AbortSignal | undefined;
    const outcome = await createPipeline<Log>({ name: '시험', stages: [{ name: '느림', timeoutMs: 10, run: (_, tools) => ((signal = tools.signal), new Promise(() => {})) }] }).run(start());
    expect(outcome).toMatchObject({ status: 'failed', stage: '느림', error: expect.any(TimeoutError) });
    expect(signal?.aborted).toBe(true);
  });
  it('다시 할 횟수와 다시 해도 되는 실패를 지킨다', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('1')).mockRejectedValueOnce(new Error('2')).mockResolvedValue(undefined);
    const waits = vi.fn(() => 1);
    expect(await createPipeline({ name: '시험', stages: [{ name: '가', run, retry: { times: 2, delayMs: waits } }] }).run({})).toMatchObject({ status: 'done', completed: ['가'] });
    expect(waits.mock.calls).toEqual([[1], [2]]);
    const never = vi.fn().mockRejectedValue(new Error('권한 없음'));
    expect(await createPipeline({ name: '시험', stages: [{ name: '가', run: never, retry: { times: 5, when: () => false } }] }).run({})).toMatchObject({ status: 'failed' });
    expect(never).toHaveBeenCalledOnce();
  });
  it('다시 하려고 쉬는 동안에도 바로 취소된다', async () => {
    const abort = new AbortController();
    const outcome = createPipeline({ name: '시험', stages: [{ name: '가', run: () => Promise.reject(new Error('x')), retry: { times: 1, delayMs: 60_000 } }] }).run({}, { signal: abort.signal });
    setTimeout(() => abort.abort(), 10);
    expect(await outcome).toMatchObject({ status: 'cancelled', stage: '가' });
  });
});

describe('지켜보기 (around)', () => {
  const watch = () => {
    const infos: AroundInfo<Log>[] = [];
    const ended: string[] = [];
    const around: Around<Log> = async (info, next) => {
      infos.push(info);
      const label = info.stage ?? '전체';
      await next().then(({ stopped }) => ended.push(`${label} ${stopped ?? '끝'}`), (error: Error) => (ended.push(`${label} ${error.message}`), Promise.reject(error)));
    };
    return { infos, ended, around };
  };
  it('실행 전체와 단계마다 한 번씩, 누가 누구 안인지와 함께 받는다', async () => {
    const { infos, around } = watch();
    await createPipeline<Log>({ name: '시험', around: [around], stages: [step('가'), { name: '감쌈', wrap: (_, next) => next() }, step('나')] }).run(start(), { origin: '부른 곳' });
    const nameOf = (id: string | null) => infos.find((info) => info.id === id)?.stage ?? (id && '전체');
    expect(infos.map(({ kind, stage, parentId, origin }) => [kind, stage, nameOf(parentId), origin])).toEqual([
      ['pipeline', null, null, '부른 곳'],
      ['run', '가', '전체', '부른 곳'],
      ['wrap', '감쌈', '전체', '부른 곳'],
      ['run', '나', '감쌈', '부른 곳'],
    ]);
  });
  it('실패와 다시 하기도 모두 보인다', async () => {
    const { infos, ended, around } = watch();
    await createPipeline<Log>({ name: '시험', around: [around], stages: [{ name: '가', run: () => Promise.reject(new Error('끊김')), retry: { times: 1 } }] }).run(start());
    expect(infos.map(({ attempt }) => attempt)).toEqual([1, 1, 2]);
    expect(ended).toEqual(['가 끊김', '가 끊김', '전체 끊김']);
  });
  it('지켜보는 쪽이 던지거나, 부르지 않거나, 실패를 삼켜도 결과는 같다', async () => {
    const bad: Around<Log>[] = [() => Promise.reject(new Error('고장')), async () => undefined, (_, next) => next().catch(() => undefined)];
    for (const around of bad) {
      const context = start();
      expect(await createPipeline<Log>({ name: '시험', around: [around, watch().around], stages: [step('가')] }).run(context)).toMatchObject({ status: 'done' });
      expect(context.log).toEqual(['가']);
      expect(await createPipeline<Log>({ name: '시험', around: [around], stages: [{ name: '가', run: () => Promise.reject(new Error('x')) }] }).run(start())).toMatchObject({ status: 'failed', stage: '가' });
    }
  });
});
