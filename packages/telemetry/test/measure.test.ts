import { createPipeline } from 'pipeline';
import { describe, expect, it } from 'vitest';
import { measureStages } from '../src/index';
import { asyncContext } from '../src/node';
import { setup, wait } from './helpers';

describe('재기', () => {
  it('바로 끝나는 일은 바로, 기다리는 일은 기다려서 값을 그대로 돌려준다', async () => {
    const { telemetry, span } = setup();
    expect(telemetry.measure('계산', { attributes: { size: 3, 없음: undefined } }, () => 42)).toBe(42);
    await expect(telemetry.measure('읽기', async () => (await wait(20), '글'))).resolves.toBe('글');
    expect(span('계산')).toMatchObject({ status: 'ok', parentId: null, attributes: { size: 3 }, service: '시험' });
    expect(span('읽기').durationMs).toBeGreaterThan(15);
    expect(Math.abs(span('읽기').at - Date.now())).toBeLessThan(2000);
  });
  it('실패는 까닭과 함께 남기고 그대로 던진다. 그만둔 것은 실패로 세지 않는다', async () => {
    const { telemetry, span } = setup();
    const error = new TypeError('못 읽음', { cause: new Error('잠김') });
    expect(() => telemetry.measure('바로', () => { throw error; })).toThrow(error);
    await expect(telemetry.measure('나중', () => Promise.reject(error))).rejects.toBe(error);
    expect(span('나중')).toMatchObject({ status: 'error', error: { type: 'TypeError', message: '못 읽음', stack: expect.stringContaining('까닭: Error: 잠김') } });
    await telemetry.measure('그만', () => Promise.reject(new DOMException('', 'AbortError'))).catch(() => undefined);
    expect(span('그만')).toMatchObject({ status: 'cancelled', error: null, attributes: {} });
  });
  it('이미 시작한 일은 그때부터 잰다', () => {
    const { telemetry, span } = setup({ userTimings: true });
    const at = Date.now() - 500;
    telemetry.start('켜기', { at }).end();
    expect(span('켜기').at).toBe(at);
    expect(span('켜기').durationMs).toBeGreaterThanOrEqual(499);
    expect(span('켜기').durationMs).toBeLessThan(1500);
  });
  it('안쪽을 잴 때 받은 것으로 재면 어디서든 안에 놓인다', async () => {
    const { telemetry, path } = setup();
    await telemetry.measure('열기', async (opening) => {
      await wait(1);
      await Promise.all([opening.measure('읽기', () => wait(2)), opening.measure('바꾸기', async (changing) => (await wait(1), changing.measure('나누기', () => 1)))]);
    });
    expect([path('읽기'), path('나누기')]).toEqual(['열기 > 읽기', '열기 > 바꾸기 > 나누기']);
  });
  it('asyncContext를 넘기면 await 뒤에도, 동시에 돌아도 저절로 안에 놓인다', async () => {
    const { telemetry, path, logs, span } = setup({ context: asyncContext() });
    const open = (name: string) => telemetry.measure(name, async () => (await wait(3), telemetry.log.info(`${name} 로그`), telemetry.measure(`${name} 안`, () => 1)));
    await Promise.all([open('가'), open('나')]);
    expect([path('가 안'), path('나 안')]).toEqual(['가 > 가 안', '나 > 나 안']);
    expect(logs().map((log) => log.spanId)).toEqual([span('가').spanId, span('나').spanId]);
  });
  it('조각이 이어서 오는 일은 첫 조각의 때와 개수를 남기고, 안쪽도 이어진다', async () => {
    const { telemetry, span, path } = setup({ context: asyncContext() });
    async function* source() {
      yield 1;
      await wait(1);
      telemetry.measure('조각 안', () => 1);
      yield 2;
    }
    const got: number[] = [];
    for await (const item of telemetry.measureStream('답변', {}, source)) got.push(item);
    expect(got).toEqual([1, 2]);
    expect(span('답변')).toMatchObject({ status: 'ok', attributes: { 'stream.items': 2 }, events: [{ name: 'first item' }] });
    expect(path('조각 안')).toBe('답변 > 조각 안');
  });
  it('받는 쪽이 도중에 그만두면 원래 것도 닫고 그만둔 것으로 남긴다', async () => {
    const { telemetry, span } = setup();
    let closed = false;
    async function* source() {
      try {
        for (;;) yield 1;
      } finally {
        closed = true;
      }
    }
    for await (const _ of telemetry.measureStream('답변', {}, source)) break;
    expect(closed).toBe(true);
    expect(span('답변').status).toBe('cancelled');
  });
  it('아직 끝나지 않은 것을 볼 수 있고, 두 번 끝내도 한 번만 남는다', () => {
    const { telemetry, spans } = setup();
    const measurement = telemetry.start('기다림');
    expect(telemetry.running()).toMatchObject([{ name: '기다림', spanId: measurement.spanId }]);
    measurement.end();
    measurement.fail(new Error('늦음'));
    expect(telemetry.running()).toEqual([]);
    expect(spans()).toMatchObject([{ status: 'ok' }]);
  });
  it('남길 비율이 0이면 재는 일은 그대로 하고 남기지만 않는다', () => {
    const { telemetry, spans } = setup({ sampleRatio: 0 });
    expect(telemetry.measure('계산', (outer) => outer.measure('안', () => 1))).toBe(1);
    expect(spans()).toEqual([]);
  });
});

describe('프로세스 사이', () => {
  it('이음표를 넘기면 다른 프로세스가 잰 것도 한 흐름이 된다', async () => {
    const screen = setup({ service: '화면' });
    const host = setup({ service: '본체' });
    await screen.telemetry.measure('열기', async (opening) => {
      const carrier = JSON.parse(JSON.stringify(opening.carrier()));
      await host.telemetry.measure('파일 읽기', { parent: carrier }, () => wait(1));
    });
    expect(screen.telemetry.receive(JSON.parse(JSON.stringify(host.memory.getRecords())))).toBe(0);
    expect(screen.path('파일 읽기')).toBe('열기 > 파일 읽기');
    expect(screen.span('파일 읽기').service).toBe('본체');
  });
  it('모양이 틀린 것은 받지 않는다', () => {
    const { telemetry, memory } = setup();
    expect(telemetry.receive([{ kind: 'span' }, null])).toBe(2);
    expect(telemetry.receive('x')).toBe(1);
    expect(memory.getRecords()).toEqual([]);
  });
});

describe('pipeline에 끼우기', () => {
  it('단계마다, 다시 한 것까지 재고, 부른 쪽의 흐름에 이어진다', async () => {
    const { telemetry, pathOf, spans, span } = setup();
    const stages = measureStages(telemetry, { attributes: ({ stage }) => ({ stage: stage ?? 'all' }) });
    let tries = 0;
    const pipeline = createPipeline<object>({
      name: 'document.open',
      around: [stages.around],
      stages: [
        { name: 'read', retry: { times: 1 }, run: async () => { await wait(1); if ((tries += 1) === 1) throw new Error('잠김'); } },
        { name: 'guard', wrap: (_, next) => next() },
        { name: 'parse', run: async (_, { id }) => { await wait(1); stages.of(id)!.measure('tokens', () => 1); } },
        { name: 'cached', run: (_, { stop }) => stop('이미 있음') },
      ],
    });
    // 동시에 돌려도 섞이지 않는다
    await Promise.all([telemetry.measure('click', (click) => pipeline.run({}, { origin: click })), pipeline.run({}, { origin: telemetry.start('other').carrier() })]);
    const inside = 'document.open > document.open.guard > document.open.parse > tokens';
    expect(spans().filter(({ name }) => name === 'tokens').map(pathOf).sort()).toEqual([`click > ${inside}`, inside]);
    const reads = spans().filter((record) => record.name === 'document.open.read');
    expect(reads.map(({ status, attributes }) => [status, attributes['attempt']])).toContainEqual(['error', undefined]);
    expect(reads.some(({ attributes }) => attributes['attempt'] === 2)).toBe(true);
    expect(span('document.open').attributes).toMatchObject({ stopped: '이미 있음', stage: 'all' });
    expect(new Set(spans().map(({ traceId }) => traceId)).size).toBe(2);
  });
  it('검사가 막은 것은 오류로 모으지 않고, 어떤 까닭인지만 남긴다', async () => {
    const { telemetry, spans } = setup();
    const pipeline = createPipeline<object>({ name: 'access', around: [measureStages(telemetry).around], required: ['login'], stages: [{ name: 'login', run: (_, { deny }) => deny({ code: 'login.required' }) }] });
    expect(await pipeline.run({})).toMatchObject({ status: 'denied' });
    expect(spans().map(({ name, status, attributes }) => [name, status, attributes['stopped']]).sort()).toEqual([['access', 'ok', 'login.required'], ['access.login', 'ok', 'login.required']]);
  });
});

it('재는 데 드는 시간은 한 번에 0.1ms보다 짧다', () => {
  const { telemetry } = setup({ sinks: [] });
  // 다른 프로그램 때문에 늦어진 것을 빼려고 여러 묶음 가운데 가장 빠른 것을 본다
  const batches = Array.from({ length: 20 }, () => {
    const startedAt = performance.now();
    for (let i = 0; i < 1000; i += 1) telemetry.measure('빈 일', { attributes: { i } }, () => i);
    return performance.now() - startedAt;
  });
  const each = Math.min(...batches) / 1000;
  console.log(`한 번 재는 데 ${(each * 1000).toFixed(1)}µs`);
  expect(each).toBeLessThan(0.1);
});
