import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SpanRecord, TelemetryRecord } from 'telemetry';
import { z } from 'zod';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnvironmentService } from '../../src/platform/environment/node/environmentService';
import { AppError } from '../../src/platform/ipc/common/appError';
import { ContractPeer, createTransportPair, defineNotice, defineRequest, type IpcMessage } from '../../src/platform/ipc/common/ipc';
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

describe('성능 개편 체계 (신규 파트 · 블랙박스 · 프로파일 · 스냅샷)', () => {
  it('render · process · storage · features · incidents 파트를 O(1) 라우팅해 저장한다', async () => {
    host.service.metric('render.fps', 59, 'fps');
    host.service.metric('process.cpu', 18, '%');
    host.service.measure('storage.record.list', () => 1);
    host.service.measure('features.noteGraph.build', { attributes: { nodes: 120 } }, () => 1);
    host.service.incident({ name: 'budget.frame.drop', severity: 'warn', category: 'frame', value: 28, threshold: 45, unit: 'fps' });
    await host.dispose();

    expect(names('render')).toEqual(['render.fps']);
    expect(names('process')).toEqual(['process.cpu']);
    expect(names('storage')).toEqual(['storage.record.list']);
    expect(names('features')).toEqual(['features.noteGraph.build']);
    expect(names('incidents')).toEqual(['budget.frame.drop']);
  });

  it('30초 블랙박스 덤프, V8 CPU 프로파일 채집, 프로세스 스냅샷이 정상 동작한다', async () => {
    const customHost = createTelemetryHost({
      folder,
      attributes: { commit: 'abc', run: 'r2', build: 'dev' },
      readProcesses: () => [{ type: 'Browser', pid: 100, cpuPercent: 4.5, memoryMB: 180 }],
    });
    customHost.service.measure('features.export.run', () => 1);
    const snap = customHost.processSnapshot();
    expect(snap.processes).toEqual([{ type: 'Browser', pid: 100, cpuPercent: 4.5, memoryMB: 180 }]);
    expect(snap.mainRssMB).toBeGreaterThan(0);

    const dumped = await customHost.dump('verify');
    expect(existsSync(dumped.path)).toBe(true);
    expect(dumped.bytes).toBeGreaterThan(50);

    const cpu = await customHost.captureProfile(30);
    expect(existsSync(cpu.path)).toBe(true);
    expect(cpu.bytes).toBeGreaterThan(50);

    await customHost.dispose();
  });
});
