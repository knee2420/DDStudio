import { JsonTraceSerializer } from '@opentelemetry/otlp-transformer';
import { SimpleSpanProcessor, TracerProvider, type ReadableSpan } from '@opentelemetry/sdk-trace';
import { mkdtemp, readdir, rm, appendFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemorySink, createOtlpSink, createTelemetry, maskText, redact, toOtlpTraces, type Sink, type SpanRecord } from '../src/index';
import { toRecord } from '../src/core/spans';
import { createFileSink, readRecords, sampleProcess } from '../src/node';
import { isAsleep } from '../src/node/processSampler';
import { setup, wait } from './helpers';

describe('남길 곳', () => {
  it('하나가 실패하거나 멈춰도 다른 곳은 그대로 남는다', async () => {
    const good = createMemorySink();
    const { telemetry } = setup({ sinks: [{ id: '고장', flushMs: 0, write: () => Promise.reject(new Error('끊김')) }, { id: '멈춤', flushMs: 0, write: () => new Promise(() => {}) }, good] });
    telemetry.log.info('하나');
    telemetry.log.info('둘');
    await wait(5);
    expect(good.getRecords().map(({ name }) => name)).toEqual(['하나', '둘']);
    expect(telemetry.status()).toMatchObject([{ id: '고장', waiting: 2, written: 0, lastError: '끊김' }, { id: '멈춤' }, { id: 'memory', written: 2 }]);
  });
  it('실패하면 간격을 늘려 다시 쓰고, 순서를 지킨다', async () => {
    vi.useFakeTimers();
    try {
      const got: string[] = [];
      let broken = true;
      const telemetry = createTelemetry({ service: 's', sinks: [{ id: 'a', flushMs: 100, write: (records) => { if (broken) throw new Error('끊김'); got.push(...records.map(({ name }) => name)); } }] });
      telemetry.log.info('하나');
      await vi.advanceTimersByTimeAsync(100);
      telemetry.log.info('둘');
      broken = false;
      await vi.advanceTimersByTimeAsync(900);
      expect(got).toEqual([]);
      await vi.advanceTimersByTimeAsync(200);
      expect(got).toEqual(['하나', '둘']);
    } finally {
      vi.useRealTimers();
    }
  });
  it('자리가 모자라면 오래된 것부터 버리고 그 수를 센다', async () => {
    const got: string[] = [];
    const { telemetry } = setup({ sinks: [{ id: 'a', flushMs: 60_000, queueSize: 2, write: (records) => void got.push(...records.map(({ name }) => name)) }] });
    for (const name of ['1', '2', '3']) telemetry.log.info(name);
    await telemetry.flush();
    expect(got).toEqual(['2', '3']);
    expect(telemetry.status()[0]).toMatchObject({ dropped: 1, written: 2 });
  });
  it('종류와 무게로 고르고, 오류는 모으지 않고 바로 쓴다', async () => {
    const errors: string[] = [];
    const { telemetry } = setup({ sinks: [{ id: 'a', kinds: ['log'], minLevel: 'warn', flushMs: 60_000, write: (records) => void errors.push(...records.map(({ name }) => name)) }] });
    telemetry.log.info('가벼움');
    telemetry.usage('문서 열기');
    telemetry.log.warn('주의');
    expect(errors).toEqual([]);
    telemetry.log.error('오류', new Error('x'));
    await wait(1);
    expect(errors).toEqual(['주의', '오류']);
  });
  it('동의하지 않으면 받지 않고, 거두면 쌓아 둔 것도 보내지 않는다', async () => {
    let agreed = false;
    const sent: string[] = [];
    const { telemetry } = setup({ sinks: [{ id: '밖', flushMs: 60_000, allowed: () => agreed, write: (records) => void sent.push(...records.map(({ name }) => name)) }] });
    telemetry.usage('동의 전');
    agreed = true;
    telemetry.usage('동의함');
    await telemetry.flush();
    telemetry.usage('거두기 직전');
    agreed = false;
    await telemetry.flush();
    agreed = true;
    await telemetry.flush();
    expect(sent).toEqual(['동의함']);
  });
  it('닫을 때 남은 것을 쓰고, 뺀 곳에는 더 남기지 않는다', async () => {
    const [first, second] = [[] as string[], [] as string[]];
    const sink = (id: string, to: string[]): Sink => ({ id, flushMs: 60_000, write: (records) => void to.push(...records.map(({ name }) => name)) });
    const { telemetry } = setup({ sinks: [sink('a', first)] });
    const remove = telemetry.addSink(sink('b', second));
    expect(() => telemetry.addSink(sink('b', second))).toThrow('같은 이름');
    telemetry.log.info('하나');
    await remove();
    telemetry.log.info('둘');
    await telemetry.dispose();
    expect([first, second]).toEqual([['하나', '둘'], ['하나']]);
  });
});

describe('가리기', () => {
  it.each([
    ['C:\\Users\\지니\\비밀 계획 (1).md:10:5', '<경로>:10:5'],
    ['at open (C:/앱/src/a.ts:3:1)', 'at open (<경로>:3:1)'],
    ['\\\\서버\\공유\\a.md', '<경로>'],
    ["ENOENT: '/Users/me/my notes/a.md'", "ENOENT: '<경로>"],
    ['file:///C:/Users/me/a.md', 'file:///<경로>'],
    ['보낸 곳 a.b+c@example.co.kr 님', '보낸 곳 <메일> 님'],
    ['GET https://example.com/?q=비밀 실패', 'GET <주소> 실패'],
    ['열쇠 sk-abcdefghijklmnop1234', '열쇠 <열쇠>'],
    ['3/4 완료, 비율 1:2, and/or', '3/4 완료, 비율 1:2, and/or'],
  ])('%s', (given, expected) => expect(maskText(given)).toBe(expected));

  const run = (options?: Parameters<typeof redact>[0]) => {
    const memory = createMemorySink({ process: [redact(options)] });
    const { telemetry } = setup({ sinks: [memory] });
    const measurement = telemetry.start('open', { attributes: { apiKey: 'abc', access_token: 'x', 'gen_ai.usage.input_tokens': 12, 'gen_ai.input.messages': '비밀 이야기', 'gen_ai.tool.call.arguments': '{"path":"비밀.md"}', path: 'C:\\a\\b.md', files: ['C:\\a', '문서'] } });
    measurement.fail(new Error("'C:\\a\\비밀.md'을 열지 못함"));
    return memory.getRecords()[0] as SpanRecord;
  };
  it('열쇠와 에이전트와 나눈 글은 가리고, 토큰 수는 남긴다', () => {
    const { attributes, error } = run();
    expect(attributes).toEqual({ apiKey: '<가림>', access_token: '<가림>', 'gen_ai.usage.input_tokens': 12, 'gen_ai.input.messages': '<가림>', 'gen_ai.tool.call.arguments': '<가림>', path: '<경로>', files: ['<경로>', '문서'] });
    expect(JSON.stringify(error)).not.toContain('비밀');
  });
  it('밖으로 보낼 때는 적어 둔 이름만 남기고 글을 뺀다', () => {
    const record = run({ allow: ['gen_ai.usage.input_tokens'], messages: 'drop' });
    expect(record.attributes).toEqual({ 'gen_ai.usage.input_tokens': 12 });
    expect(record.error).toEqual({ type: 'Error', message: '<가림>', stack: null });
  });
  it('가리다가 실패하면 가리지 않은 채로 남기지 않고 버린다', () => {
    const memory = createMemorySink({ process: [() => { throw new Error('고장'); }] });
    const { telemetry } = setup({ sinks: [memory] });
    telemetry.log.info('비밀');
    expect(memory.getRecords()).toEqual([]);
    expect(telemetry.status()[0]).toMatchObject({ dropped: 1 });
  });
});

describe('파일', () => {
  let folder: string;
  beforeEach(async () => void (folder = await mkdtemp(join(tmpdir(), 'telemetry-'))));
  afterEach(() => rm(folder, { recursive: true, force: true }));
  it('다시 켜도 이어 적고, 커지면 옛것을 정한 개수만 남긴다', async () => {
    const file = join(folder, 'logs', 'app.jsonl');
    for (let round = 0; round < 8; round += 1) {
      const telemetry = createTelemetry({ service: 's', sinks: [createFileSink({ file, maxBytes: 400, keep: 2 })] });
      telemetry.log.info(`줄 ${round}`, { 채움: 'x'.repeat(60) });
      await telemetry.dispose();
    }
    expect((await readdir(join(folder, 'logs'))).sort()).toEqual(['app.jsonl', 'app.jsonl.1', 'app.jsonl.2']);
    const names = (await readRecords(file, { keep: 2 })).map(({ name }) => name);
    expect(names.at(-1)).toBe('줄 7');
    expect(names).toEqual([...names].sort());
    expect(names.length).toBeLessThan(8);
  });
  it('깨진 줄은 건너뛰고 읽는다', async () => {
    const file = join(folder, 'app.jsonl');
    const { telemetry } = setup({ sinks: [createFileSink({ file })] });
    telemetry.measure('열기', () => 1);
    await telemetry.flush();
    await appendFile(file, '{"kind":"spa');
    expect(await readRecords(file)).toMatchObject([{ kind: 'span', name: '열기' }]);
    expect(await readRecords(join(folder, '없음'))).toEqual([]);
  });
});

describe('OTLP로 보내기', () => {
  it('공식 라이브러리가 만드는 것과 같은 모양이다', () => {
    const spans: ReadableSpan[] = [];
    const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: { export: (given, done) => (spans.push(...given), done({ code: 0 })), shutdown: async () => {} } })] });
    const span = provider.getTracer('우리').startSpan('열기', { attributes: { 글: 'a', 수: 3, 비율: 0.5, 참: true, 목록: ['x', 'y'] } });
    span.addEvent('첫 조각', { n: 1 });
    span.end();
    return new Promise<void>((resolve) => setTimeout(resolve)).then(() => {
      const official = JSON.parse(new TextDecoder().decode(JsonTraceSerializer.serializeRequest(spans)!)).resourceSpans[0].scopeSpans[0].spans[0];
      const ours = JSON.parse(JSON.stringify(toOtlpTraces([toRecord(spans[0]!, 's')]))).resourceSpans[0].scopeSpans[0].spans[0];
      const { startTimeUnixNano, endTimeUnixNano, events, ...same } = ours;
      expect(official).toMatchObject(same);
      expect(official.events[0]).toMatchObject({ name: events[0].name, attributes: events[0].attributes });
      // 우리는 백만분의 1초까지만 남긴다
      expect(Math.abs(Number(BigInt(official.startTimeUnixNano) - BigInt(startTimeUnixNano)))).toBeLessThan(2000);
      expect(Math.abs(Number(BigInt(official.endTimeUnixNano) - BigInt(endTimeUnixNano)))).toBeLessThan(2000);
    });
  });
  it('남긴 곳마다 묶어 보내고, 받는 쪽이 거절하면 다시 보낸다', async () => {
    const bodies: { url: string; body: any }[] = [];
    let status = 503;
    const server = createServer(async (request, response) => {
      let text = '';
      for await (const chunk of request) text += chunk;
      if (status === 200) bodies.push({ url: request.url!, body: JSON.parse(text) });
      response.writeHead(status).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { telemetry } = setup({ sinks: [createOtlpSink({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, flushMs: 60_000 })] });
      telemetry.measure('열기', () => telemetry.log.info('여는 중'));
      telemetry.metric('memory', 1);
      await telemetry.flush();
      expect(telemetry.status()[0]).toMatchObject({ waiting: 2, lastError: expect.stringContaining('503') });
      status = 200;
      await telemetry.flush();
      expect(bodies.map(({ url }) => url).sort()).toEqual(['/v1/logs', '/v1/traces']);
      expect(bodies.find(({ url }) => url === '/v1/traces')!.body.resourceSpans[0].resource.attributes).toEqual([{ key: 'service.name', value: { stringValue: '시험' } }]);
    } finally {
      server.close();
    }
  });
});

it('프로세스의 상태를 정한 간격으로 남긴다', async () => {
  const { telemetry, memory } = setup();
  const stop = sampleProcess(telemetry, { everyMs: 20, more: () => [{ name: 'gpu.memory', value: 7, unit: 'MB' }] });
  await wait(70);
  stop();
  const count = memory.getRecords().length;
  expect(new Set(memory.getRecords().map(({ name }) => name))).toEqual(new Set(['process.cpu', 'process.memory', 'process.heap', 'process.loop_delay_max', 'gpu.memory']));
  await wait(40);
  expect(memory.getRecords()).toHaveLength(count);
});

it('컴퓨터가 잠든 시간은 멈춘 것으로 세지 않는다. 오래 일하느라 멈춘 것은 센다', () => {
  expect(isAsleep(2_735_894, 40)).toBe(true);
  expect(isAsleep(40_000, 39_000)).toBe(false);
  expect(isAsleep(900, 0)).toBe(false);
});
