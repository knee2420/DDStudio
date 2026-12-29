import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { frameStats, refreshOf, SLOWEST_REFRESH_MS } from '../src/browser/frameStats';
import { createStallTracker } from '../src/browser/stallTracker';
import { BASE_SIGNALS, buildTimeline, compareRuns, createAggregator, createBudgetWatcher, createFlightRecorder, createMemorySink, createRouterSink, createTelemetry, redact, summarizeMetrics, type IncidentRecord, type MetricRecord, type Signal, type TelemetryRecord } from '../src/index';
import { createCaptureStore, createIncidentCapture } from '../src/node';
import { setup, wait } from './helpers';

const metric = (name: string, value: number, more: Partial<MetricRecord> = {}): MetricRecord => ({ kind: 'metric', service: 'window', at: Date.now(), name, value, unit: 'ms', attributes: {}, ...more });

describe('들어오는 문', () => {
  it('모든 기록이 한 번만 거치고, 어느 남길 곳도 거치지 않은 것을 받지 않는다', () => {
    let count = 0;
    const [memory, recorder] = [createMemorySink(), createFlightRecorder()];
    const telemetry = createTelemetry({ service: '시험', sinks: [memory, recorder.sink], process: [redact(), (record) => ((count += 1), { ...record, attributes: { ...record.attributes, run: 'r1' } })] });
    telemetry.log.error('실패', new Error("open 'C:\\Users\\kim\\비밀.md'"));
    telemetry.receive([metric('web.long_task', 80, { attributes: { file: 'http://localhost:5173/@fs/C:/Users/kim/a.ts' } })], { trusted: true });
    expect(count).toBe(2);
    for (const records of [memory.getRecords(), recorder.snapshot('시험').records]) {
      expect(records.map(({ attributes }) => attributes['run'])).toEqual(['r1', 'r1']);
      expect(JSON.stringify(records)).not.toMatch(/kim|비밀/);
    }
  });
  it('거치다가 실패하면 들이지 않고 그 수를 센다', () => {
    const memory = createMemorySink();
    const telemetry = createTelemetry({ service: '시험', sinks: [memory], process: [() => { throw new Error('고장'); }] });
    telemetry.metric('값', 1);
    expect(memory.getRecords()).toEqual([]);
    expect(telemetry.status()).toContainEqual(expect.objectContaining({ id: 'entry', dropped: 1 }));
  });
  it('갈래마다 나누어 준다', async () => {
    const parts = new Map<string, TelemetryRecord[]>();
    const router = createRouterSink({ flushMs: 0, route: ({ name }) => name.split('.'), create: (part) => ({ id: part, write: (records) => void parts.set(part, [...(parts.get(part) ?? []), ...records]) }) });
    const telemetry = createTelemetry({ service: '시험', sinks: [router] });
    telemetry.metric('a.b', 1);
    telemetry.metric('a.c', 1);
    await telemetry.flush();
    expect([...parts].map(([part, records]) => [part, records.length])).toEqual([['a', 2], ['b', 1], ['c', 1]]);
  });
});

describe('멈춤 세기', () => {
  const run = (work: (tracker: ReturnType<typeof createStallTracker>) => void) => {
    const seen: string[] = [];
    work(createStallTracker(50, ({ from, entry }) => seen.push(`${from} ${entry.duration}`)));
    return seen;
  };
  const frame = { startTime: 0, duration: 4223, blockingDuration: 4122 };
  const task = { startTime: 20, duration: 4132 };

  it('같은 멈춤은 어떤 차례로 와도 한 번이다', () => {
    expect(run((t) => { t.frame(frame); t.task(task); t.settle(task); })).toEqual(['frame 4223']);
    expect(run((t) => { t.task(task); t.frame(frame); t.settle(task); })).toEqual(['frame 4223']);
    // 기다리다 먼저 남긴 뒤에 frame이 온다
    expect(run((t) => { t.task(task); t.settle(task); t.frame(frame); })).toEqual(['task 4132']);
  });
  it('겹치지 않는 것은 따로 세고, 한 그림 안의 둘은 하나다', () => {
    const next = { startTime: 5000, duration: 90 };
    expect(run((t) => { t.frame(frame); t.task(next); t.settle(next); })).toEqual(['frame 4223', 'task 90']);
    expect(run((t) => { t.task(task); t.task({ startTime: 4160, duration: 60 }); t.frame(frame); })).toEqual(['frame 4223']);
  });
  it('짧거나 화면을 붙잡지 않은 것은 세지 않는다', () => {
    expect(run((t) => { t.frame({ startTime: 0, duration: 300, blockingDuration: 0 }); t.frame({ startTime: 400, duration: 40, blockingDuration: 5 }); })).toEqual([]);
  });
});

describe('그리는 간격', () => {
  it('120Hz 화면의 고른 간격은 늦은 것이 아니고, 한 장을 건너뛰면 늦은 것이다', () => {
    const deltas = [...Array.from({ length: 60 }, () => 8.3), 16.6];
    const refresh = refreshOf(deltas, SLOWEST_REFRESH_MS);
    expect(refresh).toBeCloseTo(8.3);
    expect(frameStats(deltas, refresh)).toMatchObject({ late: 1, missed: 1 });
  });
  it('내내 느린 것을 느린 화면으로 여기지 않고, 5초 넘는 멈춤도 센다', () => {
    const slow = Array.from({ length: 30 }, () => 50);
    expect(refreshOf(slow, SLOWEST_REFRESH_MS)).toBe(SLOWEST_REFRESH_MS);
    expect(frameStats([...slow, 7000], SLOWEST_REFRESH_MS)).toMatchObject({ late: 31, max: 7000 });
  });
});

describe('모으기', () => {
  it('자주 오는 값은 한 줄로 모으고, 가장 나빴던 때의 사정을 남긴다', () => {
    const { telemetry, memory } = setup();
    const aggregator = createAggregator(telemetry, { windowMs: 60_000 });
    for (let i = 1; i <= 100; i += 1) aggregator.observe('render.commit_ms', i, { by: { id: 'pane' }, about: { rows: i } });
    aggregator.observe('render.commit_ms', 5, { by: { id: 'side' } });
    aggregator.count('files.changes', 3);
    aggregator.count('files.changes', 7);
    aggregator.flush();
    expect(memory.getRecords()).toMatchObject([
      { name: 'render.commit_ms', value: 95, attributes: { id: 'pane', rows: 100 }, window: { count: 100, sum: 5050, p50: 50, p95: 95, max: 100 } },
      { attributes: { id: 'side' }, window: { count: 1 } },
      { name: 'files.changes', value: 10, unit: 'count' },
    ]);
    aggregator.flush();
    expect(memory.getRecords()).toHaveLength(3);
  });
  it('표에서는 모은 개수만큼 센다', () => {
    const window = (count: number, p50: number, max: number) => ({ count, sum: count * p50, p50, p95: max, max });
    const [row] = summarizeMetrics([metric('값', 20, { window: window(99, 10, 20) }), metric('값', 900, { window: window(1, 900, 900) })]);
    expect(row).toMatchObject({ count: 100, median: 10, p95: 20, max: 900, avg: 18.9 });
  });
});

describe('기준 넘기', () => {
  const signals: readonly Signal[] = [
    ...BASE_SIGNALS,
    { name: 'render.commit_ms', kind: 'metric', shape: 'window', per: ['id'], what: '화면 갱신', budget: { category: 'render', warn: 24, critical: 80, stat: 'max' } },
    { name: 'index.*', kind: 'span', shape: 'point', what: '색인', budget: { category: 'storage', warn: 80, critical: 300 } },
  ];
  const watch = () => {
    const recorder = createFlightRecorder();
    const { telemetry, memory } = setup();
    telemetry.addSink(recorder.sink);
    telemetry.addSink(createBudgetWatcher(telemetry, { signals, cooldownMs: 5000, explain: (record) => recorder.during(record.at, record.at + (record.durationMs ?? 0)).map(({ span, overlapMs }) => ({ name: span.name, value: overlapMs, unit: 'ms' })) }));
    const send = (...records: TelemetryRecord[]) => void telemetry.receive(records, { trusted: true });
    const incidents = () => memory.getRecords().filter((record): record is IncidentRecord => record.kind === 'incident');
    return { send, incidents };
  };
  const base = Date.now();

  it('가벼운 경보 뒤에 곧바로 온 심각한 경보를 묻지 않는다. 같은 무게는 묶고 그 수를 남긴다', () => {
    const { send, incidents } = watch();
    for (const [after, value] of [[0, 120], [500, 130], [900, 4600], [1200, 300], [8000, 260]] as const) send(metric('web.long_task', value, { at: base + after }));
    expect(incidents().map(({ severity, value, attributes }) => [severity, value, attributes['held']])).toEqual([['warn', 120, undefined], ['critical', 4600, 1], ['critical', 260, 1]]);
  });
  it('영역이 다르면 따로 세고, 묶음은 가장 나쁜 한 번으로 견준다', () => {
    const { send, incidents } = watch();
    const commit = (id: string, max: number) => metric('render.commit_ms', 3, { at: base, attributes: { id }, window: { count: 50, sum: 200, p50: 2, p95: 3, max } });
    send(commit('pane', 383), commit('side', 90), commit('list', 10));
    expect(incidents().map(({ attributes, value }) => [attributes['id'], value])).toEqual([['pane', 383], ['side', 90]]);
  });
  it('이어서 넘어야 알리는 것은 다른 프로세스의 값과 섞이지 않는다', () => {
    const { send, incidents } = watch();
    const memory = (type: string) => metric('process.memory', 1000, { at: base, attributes: { process_type: type } });
    send(memory('GPU'), memory('Tab'), memory('GPU'), memory('Tab'));
    expect(incidents()).toHaveLength(0);
    send(memory('GPU'));
    expect(incidents()).toHaveLength(1);
  });
  it('낮을수록 나쁜 값과, 이름의 앞이 같은 것도 견준다. 그때 겹쳐 돈 일을 함께 적는다', () => {
    const { send, incidents } = watch();
    const span = (name: string, at: number, durationMs: number): TelemetryRecord => ({ kind: 'span', service: 'main', scope: 't', name, at, durationMs, traceId: name, spanId: name, parentId: null, status: 'ok', error: null, attributes: {}, events: [] });
    send(span('app.open', base - 9000, 9500), span('editor.mount', base + 10, 150), span('files.read', base - 900, 100), metric('web.long_task', 260, { at: base, durationMs: 260 }));
    expect(incidents()[0]).toMatchObject({ at: base, topContributors: [{ name: 'editor.mount', value: 150 }, { name: 'app.open', value: 260 }] });
    send(metric('render.fps', 20, { at: base }), metric('render.fps', 20, { at: base + 2000 }), span('index.open', base, 500));
    expect(incidents().slice(1).map(({ name, severity }) => [name, severity])).toEqual([['render.fps', 'critical'], ['index.open', 'critical']]);
  });
});

describe('견주기와 시간축', () => {
  it('어느 쪽이 나쁜지는 등록표가 정하고, 멈춤은 일어난 때에 놓인다', () => {
    const run = (fps: number, frame: number) => [metric('render.fps', fps), metric('render.frame_ms', frame)];
    expect(compareRuns(run(60, 16), run(32, 48), { signals: BASE_SIGNALS }).regressions.map(({ name }) => name).sort()).toEqual(['render.fps', 'render.frame_ms']);
    const at = 1_000_000;
    const [first, second] = buildTimeline([metric('web.long_task', 4600, { at, durationMs: 4600 }), metric('render.heap_mb', 200, { at: at + 5000 })], 2000);
    expect([first!.at, first!.maxLongTaskMs, second!.heapMB]).toEqual([at, 4600, 200]);
  });
});

describe('파일로 남기기', () => {
  let folder: string;
  beforeEach(async () => { folder = await mkdtemp(join(tmpdir(), 'dd-captures-')); });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it('정한 개수만 남기고, 제가 만들지 않은 파일은 건드리지 않는다. 기록에는 경로를 적지 않는다', async () => {
    await writeFile(join(folder, 'bundle-메모.json'), '사람이 둔 것');
    const { telemetry, memory } = setup();
    const captures = createCaptureStore({ folder, keep: { bundle: 2 }, telemetry });
    for (let i = 1; i <= 4; i += 1) await captures.saveBundle({ schemaVersion: 2, capturedAt: i, windowMs: 1, reason: 'web.long_task', records: [] });
    expect((await readdir(folder)).sort()).toEqual(['bundle-3-web-long_task.json', 'bundle-4-web-long_task.json', 'bundle-메모.json'].sort());
    expect(memory.getRecords().at(-1)).toMatchObject({ kind: 'profile', path: expect.stringMatching(/^dd-captures-\w+\/bundle-4-web-long_task\.json$/) });
    const cpu = await captures.captureCpu(30);
    expect(Array.isArray(JSON.parse(await readFile(cpu.path, 'utf8')).nodes)).toBe(true);
  });
  it('심각한 것만, 잠시 뒤에 뒤이은 일까지 담아 쓰고, 간격 안에는 다시 쓰지 않는다', async () => {
    const recorder = createFlightRecorder();
    const { telemetry } = setup({ sinks: [recorder.sink] });
    const capture = createIncidentCapture({ recorder, captures: createCaptureStore({ folder }), afterMs: 20 });
    const incident = (severity: 'warn' | 'critical') => capture.onIncident({ name: 'web.long_task', severity, category: 'frame', value: 1, threshold: 1 });
    incident('warn');
    incident('critical');
    telemetry.metric('뒤이은 일', 1);
    await wait(120);
    incident('critical');
    await capture.dispose();
    const files = await readdir(folder);
    expect(files).toHaveLength(1);
    expect(await readFile(join(folder, files[0]!), 'utf8')).toContain('뒤이은 일');
  });
  it('닫을 때 기다리던 것을 쓴다', async () => {
    const capture = createIncidentCapture({ recorder: createFlightRecorder(), captures: createCaptureStore({ folder }), afterMs: 60_000 });
    capture.onIncident({ name: 'x', severity: 'critical', category: 'frame', value: 1, threshold: 1 });
    await capture.dispose();
    expect(await readdir(folder)).toHaveLength(1);
  });
});
