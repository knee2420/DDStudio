import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildTimeline,
  compareRuns,
  createBudgetWatcher,
  createFlightRecorder,
  createMemorySink,
  createMetricAggregator,
  createRouterSink,
  createTelemetry,
  redact,
  summarizeMetrics,
  type TelemetryRecord,
} from '../src/index';
import { captureCpuProfile, writeFlightBundle } from '../src/node';

describe('telemetry overhaul core & node', () => {
  it('RouterSink는 레코드당 process를 1회만 실행하고 해당 파트에만 O(1) 분기한다', async () => {
    let processCalls = 0;
    const buckets = new Map<string, TelemetryRecord[]>();
    const router = createRouterSink({
      id: 'router',
      flushMs: 0,
      route: (record) => (record.kind === 'incident' ? ['incidents', record.name.split('.')[0]!] : record.name.split('.')[0]!),
      create: (part) => ({
        id: part,
        write(records) {
          buckets.set(part, [...(buckets.get(part) ?? []), ...records]);
        },
      }),
      process: [
        (record) => {
          processCalls += 1;
          return record;
        },
      ],
    });
    const telemetry = createTelemetry({ service: 'test', sinks: [router] });
    telemetry.metric('render.fps', 58, 'fps');
    telemetry.metric('process.cpu', 12, '%');
    telemetry.incident({ name: 'budget.frame.drop', severity: 'warn', category: 'frame', value: 28, threshold: 45, unit: 'fps' });
    await telemetry.flush();

    expect(processCalls).toBe(3);
    expect(buckets.get('render')).toHaveLength(1);
    expect(buckets.get('process')).toHaveLength(1);
    expect(buckets.get('incidents')).toHaveLength(1);
    expect(buckets.get('budget')).toHaveLength(1);
    await telemetry.dispose();
  });

  it('MetricAggregator는 고빈도 샘플과 카운터를 창 단위로 압축한다', async () => {
    const memory = createMemorySink();
    const telemetry = createTelemetry({ service: 'test', sinks: [memory] });
    const agg = createMetricAggregator(telemetry, { windowMs: 60_000 });

    for (let i = 1; i <= 100; i += 1) agg.observe('render.commit_ms', i, 'ms', { id: 'workbench' });
    agg.count('ipc.calls', 3, 'count', { channel: 'files.read' });
    agg.count('ipc.calls', 7, 'count', { channel: 'files.read' });
    agg.flush();
    await telemetry.flush();

    const records = memory.getRecords();
    const commit = records.find((r) => r.kind === 'metric' && r.name === 'render.commit_ms');
    const calls = records.find((r) => r.kind === 'metric' && r.name === 'ipc.calls');
    expect(commit?.kind === 'metric' && commit.value).toBe(95);
    expect(commit?.attributes['count']).toBe(100);
    expect(calls?.kind === 'metric' && calls.value).toBe(10);
    agg.dispose();
    await telemetry.dispose();
  });

  it('BudgetWatcher는 연속 위반과 쿨다운을 지켜 IncidentRecord를 발행하고 FlightRecorder에 담는다', async () => {
    const recorder = createFlightRecorder({ windowMs: 30_000 });
    const telemetry = createTelemetry({ service: 'window', sinks: [recorder.sink] });
    const fired: string[] = [];
    const watcher = createBudgetWatcher(telemetry, {
      cooldownMs: 10_000,
      onIncident: (inc) => fired.push(`${inc.severity}:${inc.name}`),
    });
    telemetry.addSink(watcher);

    // FPS는 consecutive: 2 이므로 1번은 통과, 2번 연속 저하 시 발생
    telemetry.metric('render.fps', 25, 'fps');
    await telemetry.flush();
    expect(fired).toHaveLength(0);

    telemetry.metric('render.fps', 22, 'fps');
    await telemetry.flush();
    expect(fired).toEqual(['critical:budget.frame.render.fps']);

    // 쿨다운 내 재발행 억제
    telemetry.metric('render.fps', 20, 'fps');
    await telemetry.flush();
    expect(fired).toHaveLength(1);

    const bundle = recorder.snapshot('test-drop');
    expect(bundle.incidents).toHaveLength(1);
    expect(bundle.topMetrics.some((m) => m.name === 'render.fps')).toBe(true);
    expect(bundle.timeline.length).toBeGreaterThan(0);
    await telemetry.dispose();
  });

  it('summarizeMetrics, buildTimeline, compareRuns로 전후 회귀를 정확히 탐지한다', async () => {
    const beforeMem = createMemorySink();
    const afterMem = createMemorySink();
    const beforeTel = createTelemetry({ service: 'app', sinks: [beforeMem] });
    const afterTel = createTelemetry({ service: 'app', sinks: [afterMem] });

    beforeTel.metric('render.fps', 60, 'fps');
    beforeTel.metric('render.frame_p95', 16, 'ms');
    afterTel.metric('render.fps', 32, 'fps');
    afterTel.metric('render.frame_p95', 48, 'ms');
    await Promise.all([beforeTel.flush(), afterTel.flush()]);

    const metrics = summarizeMetrics(afterMem.getRecords());
    expect(metrics.find((m) => m.name === 'render.fps')?.latest).toBe(32);

    const timeline = buildTimeline(afterMem.getRecords(), 2000);
    expect(timeline[0]?.fps).toBe(32);
    expect(timeline[0]?.frameP95Ms).toBe(48);

    const diff = compareRuns(beforeMem.getRecords(), afterMem.getRecords());
    expect(diff.regressions.map((r) => r.name).sort()).toEqual(['render.fps', 'render.frame_p95']);

    await Promise.all([beforeTel.dispose(), afterTel.dispose()]);
  });

  it('trusted receive와 incident/profile redact 및 cpuprofile·bundle 파일 저장이 동작한다', async () => {
    const memory = createMemorySink({ process: [redact()] });
    const telemetry = createTelemetry({ service: 'main', sinks: [memory] });
    const refused = telemetry.receive(
      [{ kind: 'metric', service: 'window', at: Date.now(), name: 'render.fps', value: 55, unit: 'fps', attributes: {} }],
      { trusted: true },
    );
    expect(refused).toBe(0);

    const dir = await mkdtemp(join(tmpdir(), 'dd-tm-'));
    try {
      const cpu = await captureCpuProfile({ durationMs: 30, folder: dir, telemetry });
      expect(cpu.bytes).toBeGreaterThan(20);
      const rawProfile = JSON.parse(await readFile(cpu.path, 'utf8'));
      expect(Array.isArray(rawProfile.nodes)).toBe(true);

      const recorder = createFlightRecorder();
      const bundle = recorder.snapshot('unit');
      const saved = await writeFlightBundle(dir, bundle, telemetry);
      expect(saved.bytes).toBeGreaterThan(20);

      await telemetry.flush();
      const profiles = memory.getRecords().filter((r) => r.kind === 'profile');
      expect(profiles).toHaveLength(2);
      expect(profiles[0]?.kind === 'profile' && profiles[0].path).toContain('<경로>');
    } finally {
      await rm(dir, { recursive: true, force: true });
      await telemetry.dispose();
    }
  });
});
