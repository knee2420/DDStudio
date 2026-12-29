import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSignalLookup, type SpanRecord, type TelemetryRecord } from 'telemetry';
import { z } from 'zod';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnvironmentService } from '../../src/platform/environment/node/environmentService';
import { AppError } from '../../src/platform/ipc/common/appError';
import { ContractPeer, createTransportPair, defineNotice, defineRequest, type IpcMessage } from '../../src/platform/ipc/common/ipc';
import { APP_SIGNALS } from '../../src/platform/telemetry/common/signals';
import { createIpcMeter, NoTelemetry, partOf } from '../../src/platform/telemetry/common/telemetry';
import { createTelemetryHost, type TelemetryHost } from '../../src/platform/telemetry/node/telemetryHostService';

let folder: string;
let host: TelemetryHost;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dd-telemetry-'));
  host = createTelemetryHost({ folder, attributes: { commit: 'abc', run: 'r1', build: 'dev' } });
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const read = (part: string): TelemetryRecord[] => {
  const file = join(folder, part, 'records.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as TelemetryRecord) : [];
};
const names = (part: string) => read(part).map((record) => record.name);

describe('파일에 남기기', () => {
  it('이름의 첫마디로 폴더를 나누고, 줄마다 조건을 적는다', async () => {
    host.service.measure('editor.markdown.parse', { attributes: { chars: 3 } }, () => 1);
    host.service.measure('files.read', () => 1);
    host.service.measure('처음 보는 것', () => 1);
    await host.dispose();
    expect(readdirSync(folder).sort()).toEqual(['editor', 'files', 'other']);
    expect(read('editor')).toMatchObject([{ kind: 'span', service: 'main', name: 'editor.markdown.parse', attributes: { chars: 3, commit: 'abc', run: 'r1', build: 'dev' } }]);
    expect(partOf('toString.x')).toBe('other');
    // 사람이 읽는 시각이 맨 앞에 있고, at과 같은 때다
    const line = readFileSync(join(folder, 'editor', 'records.jsonl'), 'utf8');
    const [, time] = /^{"time":"(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} [+-]\d\d:\d\d)"/.exec(line)!;
    expect(new Date(time!.replace(' ', 'T').replace(' ', '')).getTime()).toBe(Math.floor(read('editor')[0]!.at));
  });
  it('실패한 일은 제 파트와 errors에 모두 있고, 로그로 남긴 실패는 errors에만 있다', async () => {
    expect(() => host.service.measure('files.read', () => { throw new Error('잠김'); })).toThrow();
    host.service.log.error('받는 곳이 없는 실패', new Error('모름'));
    await host.dispose();
    expect(names('files')).toEqual(['files.read']);
    expect(names('errors').sort()).toEqual(['files.read', '받는 곳이 없는 실패'].sort());
    expect(read('other')).toEqual([]);
  });
  it('문서의 이름과 경로는 남기지 않는다', async () => {
    expect(() => host.service.measure('files.exists', () => { throw new AppError('not_found', '비밀 계획.md'); })).toThrow();
    host.service.log.error('실패', new Error("ENOENT: open 'C:\\Users\\kim\\비밀 계획.md'"));
    await host.dispose();
    const text = readFileSync(join(folder, 'errors', 'records.jsonl'), 'utf8') + readFileSync(join(folder, 'files', 'records.jsonl'), 'utf8');
    expect(text).not.toMatch(/비밀|kim/);
    expect(text).toContain('AppError');
  });
  it('화면이 보낸 것도 함께 남기고, 모양이 틀린 것은 버린다', async () => {
    const span: SpanRecord = { kind: 'span', service: 'window', scope: 'telemetry', name: 'editor.open', at: 1, durationMs: 2, traceId: 't', spanId: 's', parentId: null, status: 'ok', error: null, attributes: {}, events: [] };
    host.receive([span, { kind: 'span' }]);
    await host.dispose();
    expect(read('editor')).toMatchObject([{ service: 'window', attributes: { commit: 'abc' } }]);
  });
});

describe('흐름', () => {
  it('시작한 곳과 끝나는 곳이 달라도 하나로 남고, 안쪽이 이어진다', async () => {
    const { flows } = host.service;
    flows.begin('문서', 'editor.open');
    flows.within('문서').measure('files.read', () => 1);
    flows.finish('문서');
    flows.finish('문서');
    await vi.waitFor(() => expect(flows.get('문서')).toBeUndefined());
    flows.within('문서').measure('files.write', () => 1);
    await host.dispose();
    const [open] = read('editor') as SpanRecord[];
    const [reading, writing] = read('files') as SpanRecord[];
    expect(names('editor')).toEqual(['editor.open']);
    expect(reading).toMatchObject({ parentId: open!.spanId });
    expect(writing).toMatchObject({ parentId: null });
  });
  it('다시 시작하거나 끝을 알려 주는 곳이 없으면 그만둔 것으로 남긴다', async () => {
    vi.useFakeTimers();
    try {
      host.service.flows.begin('문서', 'editor.first');
      host.service.flows.begin('문서', 'editor.second');
      vi.advanceTimersByTime(60_000);
      expect(host.service.flows.get('문서')).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
    await host.dispose();
    expect(read('editor')).toMatchObject([{ name: 'editor.first', status: 'cancelled' }, { name: 'editor.second', status: 'cancelled' }]);
    expect(read('errors')).toEqual([]);
  });
});

describe('통로 재기', () => {
  const Get = defineRequest('test.get', {}, { value: z.number() });
  const Said = defineNotice('test.said', {});

  it('부른 쪽과 맡은 쪽이 한 흐름이다. 알림은 재지 않는다', async () => {
    const [a, b] = createTransportPair();
    const meter = createIpcMeter(host.service);
    const [window, main] = [new ContractPeer(a, meter), new ContractPeer(b, meter)];
    main.handle(Get, () => host.service.measure('workspace.provider', async () => ({ value: 1 })));
    expect(await window.call(Get, {})).toEqual({ value: 1 });
    window.notify(Said, {});
    main.handle(defineRequest('test.fail', {}), () => { throw new AppError('locked', '비밀.md가 잠겼습니다'); });
    await expect(window.call(defineRequest('test.fail', {}), {})).rejects.toMatchObject({ code: 'locked' });
    await host.dispose();
    const spans = read('ipc') as SpanRecord[];
    const [handle, call] = ['ipc.handle.test.get', 'ipc.call.test.get'].map((name) => spans.find((span) => span.name === name)!);
    expect(handle).toMatchObject({ parentId: call!.spanId, traceId: call!.traceId });
    expect(read('workspace')).toMatchObject([{ parentId: handle!.spanId }]);
    expect(spans).toHaveLength(4);
    expect(spans.find((span) => span.name === 'ipc.call.test.fail')).toMatchObject({ status: 'error', attributes: { error_code: 'locked' } });
  });
  it('꺼져 있으면 재지 않고, 이음표도 보내지 않는다', async () => {
    const off = new NoTelemetry();
    expect(createIpcMeter(off)).toBeUndefined();
    const sent: IpcMessage[] = [];
    void new ContractPeer({ send: (message) => sent.push(message), onMessage: () => ({ dispose() {} }) }, createIpcMeter(off)).call(Get, {});
    expect(sent).toEqual([{ type: 'request', id: 1, name: 'test.get', input: {} }]);
    expect(off.measure('일', (inner) => inner.measure('안', {}, () => 7))).toBe(7);
    off.flows.begin('문서', 'editor.open').end();
    expect(off.flows.within('문서').measure('안', () => 8)).toBe(8);
  });
  it('개발 중이거나 시켰을 때만 켠다', () => {
    const path = (args: string[], env = {}) => new EnvironmentService('/data', args, env).telemetryPath;
    expect([path([]), path(['--telemetry']), path([], { ELECTRON_RENDERER_URL: 'http://localhost:5173' })]).toEqual([null, join('/data', 'telemetry'), join('/data', 'telemetry')]);
  });
});

describe('본체 한 곳에서 거르고, 견주고, 남긴다', () => {
  const stall = (value: number, attributes = {}) => ({ kind: 'metric', service: 'window', at: Date.now() - value, name: 'web.long_task', value, unit: 'ms', durationMs: value, attributes });

  it('화면이 보낸 멈춤 하나는 사건도 하나다. 그때 돌던 일과 조건이 함께 있다', async () => {
    host.service.measure('files.read', { at: Date.now() - 300 } as never, () => 1);
    host.receive([stall(400)]);
    await host.dispose();
    expect(read('web')).toHaveLength(1);
    expect(read('incidents').filter(({ kind }) => kind === 'incident')).toMatchObject([{ name: 'web.long_task', severity: 'critical', service: 'main', topContributors: [{ name: 'files.read' }], attributes: { run: 'r1' } }]);
  });
  it('심각하면 앞뒤를 captures에 남긴다. 묶음도 가려져 있고 조건이 적혀 있다', async () => {
    host.receive([stall(400, { file: 'C:\\Users\\kim\\비밀.md' })]);
    await host.dispose();
    const files = readdirSync(join(folder, 'captures'));
    expect(files).toHaveLength(1);
    const bundle = JSON.parse(readFileSync(join(folder, 'captures', files[0]!), 'utf8')) as { records: TelemetryRecord[] };
    expect(JSON.stringify(bundle)).not.toMatch(/kim|비밀/);
    expect(bundle.records.length).toBeGreaterThan(0);
    expect(bundle.records.every(({ attributes }) => attributes['commit'] === 'abc' && attributes['run'] === 'r1')).toBe(true);
  });
  it('자주 일어나는 일은 모아서 남기고, 닫을 때 모으던 것도 남긴다', async () => {
    for (const ms of [2, 3, 90]) host.service.onReactRender('editor.pane', ms > 50 ? 'mount' : 'update', ms, ms);
    host.service.count('files.watch_burst', 4);
    await host.dispose();
    expect(read('render')).toMatchObject([{ name: 'render.commit_ms', window: { count: 3, max: 90 }, attributes: { id: 'editor.pane', phase: 'mount' } }]);
    expect(read('files')).toMatchObject([{ name: 'files.watch_burst', value: 4, unit: 'count' }]);
    expect(read('incidents')).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'render.commit_ms', severity: 'critical', value: 90 })]));
  });
  it('진단 창은 최근 기록에서 뽑는다. 요즘 쓰지 않았으면 그리는 간격이 없다', async () => {
    host.receive([stall(120)]);
    host.service.onReactRender('editor.pane', 'update', 5, 5);
    await host.service.flush();
    expect(host.diagnostics()).toMatchObject({ frames: null, regions: [{ id: 'editor.pane', commits: 1 }], incidents: [{ name: 'web.long_task', severity: 'warn' }], dropped: 0 });
    const place = { at: Date.now(), attributes: { late: 9, missed: 12 }, kind: 'metric', service: 'window' };
    host.receive([{ ...place, name: 'render.fps', value: 28, unit: 'fps' }, { ...place, name: 'render.frame_ms', value: 20, unit: 'ms' }]);
    expect(host.diagnostics().frames).toEqual({ fps: 28, fpsLevel: 'critical', p95Ms: 20, p95Level: null, late: 9, missed: 12 });
    await host.dispose();
  });
  it('큰 답은 답을 만든 쪽에서 한 번만 센다', async () => {
    const [a, b] = createTransportPair();
    const meter = createIpcMeter(host.service);
    const [window, main] = [new ContractPeer(a, meter), new ContractPeer(b, meter)];
    const Big = defineRequest('test.big', {}, { text: z.string() });
    main.handle(Big, () => ({ text: 'ㄱ'.repeat(100_000) }));
    await window.call(Big, {});
    await host.dispose();
    expect(read('ipc').filter(({ name }) => name === 'ipc.payload_kb')).toMatchObject([{ value: 195, attributes: { channel: 'test.big' } }]);
  });
});

describe('등록표', () => {
  const root = join(import.meta.dirname, '../../src');
  const sources = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((path) => /\.tsx?$/.test(path)).map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));

  it('앱이 남기는 값은 모두 등록되어 있고, 등록한 모양으로만 남긴다', () => {
    const find = createSignalLookup(APP_SIGNALS);
    const shapes = { metric: 'point', observe: 'window', count: 'count' } as const;
    const used = sources.flatMap(({ path, text }) => [...text.matchAll(/(?:telemetry|aggregator)\??\.(metric|observe|count)\(\s*'([^']+)'/g)].map(([, how, name]) => ({ path, name: name!, shape: shapes[how as keyof typeof shapes] })));
    expect(used.length).toBeGreaterThan(8);
    expect(used.filter(({ name, shape }) => find('metric', name)?.shape !== shape)).toEqual([]);
  });
  it('모든 값의 파트가 있다', () => {
    expect(APP_SIGNALS.filter(({ name }) => partOf(name) === 'other')).toEqual([]);
  });
  it('재지 않는 앱은 재는 도구를 불러오지 않는다', () => {
    const loads = sources.filter(({ text }) => /import (?!type )[^;]*from 'telemetry(\/\w+)?'/.test(text)).map(({ path }) => path.replaceAll('\\', '/'));
    // 앞의 셋은 켤 때만 부르는 것(telemetryService, telemetryHostService)이 부른다. agentHost는 제 프로세스에서 따로 정한다
    expect(loads.filter((path) => !path.startsWith('platform/agentHost/')).sort()).toEqual(['platform/telemetry/browser/telemetryService.ts', 'platform/telemetry/common/signals.ts', 'platform/telemetry/node/diagnose.ts', 'platform/telemetry/node/telemetryHostService.ts']);
    expect(sources.filter(({ text }) => /import (?!type )[^;]*common\/signals'/.test(text)).map(({ path }) => path.replaceAll('\\', '/')).sort()).toEqual(['platform/telemetry/node/diagnose.ts', 'platform/telemetry/node/telemetryHostService.ts']);
  });
});
