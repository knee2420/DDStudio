import type { Identity } from 'auth';
import { createEntitlements, type Policy } from 'entitlement';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SpanRecord, TelemetryRecord } from 'telemetry';
import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { Emitter } from '../../src/base/common/event';
import { IAgentRunHostService } from '../../src/platform/agentRuns/common/agentRuns';
import { IActivityHostService, IApprovalHostService, ITaskHostService } from '../../src/platform/agentTasks/common/agentTasks';
import { registerAgentTool } from '../../src/platform/agentTasks/common/agentTool';
import { IRunClock } from '../../src/platform/agentTasks/common/runClock';
import { ICommandGate } from '../../src/platform/agentTasks/node/commandGate';
import { IAuthHostService } from '../../src/platform/auth/common/auth';
import { catalog, type PlanId } from '../../src/platform/entitlement/common/catalog';
import { IEntitlementHostService } from '../../src/platform/entitlement/common/entitlementHost';
import { getSingletonServices } from '../../src/platform/instantiation/common/extensions';
import { InstantiationService } from '../../src/platform/instantiation/common/instantiation';
import { defineRequest, IPC_CHANNEL, type IpcMessage } from '../../src/platform/ipc/common/ipc';
import { IpcMainService } from '../../src/platform/ipc/electron-main/ipcMainService';
import { IRequestPipeline, REQUEST_STAGES } from '../../src/platform/pipeline/common/requestPipeline';
import '../../src/platform/pipeline/node/requestPipelineService';
import { ITelemetryService, NoTelemetry } from '../../src/platform/telemetry/common/telemetry';
import { createTelemetryHost } from '../../src/platform/telemetry/node/telemetryHostService';

const bus = vi.hoisted(() => ({ receive: null as null | ((event: unknown, envelope: unknown) => void) }));
vi.mock('electron', () => ({ ipcMain: { on: (_: string, listener: never) => void (bus.receive = listener), off: () => undefined } }));

const PERSON: Identity = { userId: 'u1', name: '김', email: null, team: { id: 't1', name: '팀' }, role: 'viewer' };

/** 로그인만 흉내 낸다. 요금제와 팀 규칙의 판정은 진짜다 */
async function open({ person = PERSON as Identity | null, plan = 'basic' as PlanId, policies = [] as Policy[], telemetry = new NoTelemetry() as ITelemetryService } = {}) {
  const entitlements = createEntitlements({
    catalog,
    provider: { id: 'test', load: async (subject) => ({ grant: { subject, plan, policies, issuedAt: Date.now(), validUntil: null } }) },
  });
  await entitlements.setSubject(person && { user: person.userId, team: person.team?.id ?? null });
  const task = { run: { request: { permission: 'ask', scope: { web: 'auto', uris: [], sourceIds: [] }, context: [], allowed: [] }, agents: [{ agentId: 'main', parentId: null }, { agentId: 'helper', parentId: 'main' }] }, excluded: [], granted: [] };
  const services = new InstantiationService(getSingletonServices(), [
    [IAuthHostService, { ready: Promise.resolve(), onDidChange: new Emitter<void>().event, current: () => ({ identity: person }) }],
    [IEntitlementHostService, { ready: Promise.resolve(), check: entitlements.check, checkRoom: (limit: string, used: number) => entitlements.checkLimit(limit, used) }],
    [ITelemetryService, telemetry],
    [ITaskHostService, { onDidEnd: new Emitter().event, requireRunning: () => task, signalOf: () => new AbortController().signal } as never],
    [IActivityHostService, { publish: async () => undefined } as never],
    [IApprovalHostService, {} as never],
    [IAgentRunHostService, { report: () => undefined } as never],
    [IRunClock, { add: () => undefined } as never],
  ]);
  return { services, requests: services.get(IRequestPipeline) };
}
const EXPORT = { name: 'test.export', from: 'window', feature: 'export' } as const;
const PLAIN = { name: 'test.plain', from: 'window', feature: null } as const;

it('로그인, 팀 규칙, 요금제 순서로 지나고, 셋 다 빠뜨릴 수 없다', async () => {
  const { requests } = await open();
  expect(requests.stages().map(({ name, required }) => [name, required])).toEqual([['login', true], ['team', true], ['plan', true]]);
});

it('막히면 일을 하지 않고, 까닭마다 다르게 던진다', async () => {
  const work = vi.fn(() => '했다');
  const signedOut = await open({ person: null });
  await expect(signedOut.requests.run(EXPORT, work)).rejects.toMatchObject({ code: 'needs_sign_in', blocked: { name: 'export', needs: 'basic', signedIn: false } });
  const free = await open({ plan: 'free' });
  await expect(free.requests.run(EXPORT, work)).rejects.toMatchObject({ code: 'needs_plan', blocked: { needs: 'basic', signedIn: true } });
  // 팀이 막은 것은 요금제를 올려도 풀리지 않으므로 요금제를 안내하지 않는다
  const inTeam = await open({ plan: 'premium', policies: [{ deny: ['export'], limits: {} }] });
  await expect(inTeam.requests.run(EXPORT, work)).rejects.toMatchObject({ code: 'denied', message: '내보내기: 팀에서 쓰지 않기로 했습니다' });
  expect(work).not.toHaveBeenCalled();
  await expect((await open()).requests.run(EXPORT, work)).resolves.toBe('했다');
});

it('가르지 않는 일은 로그인하지 않아도 되고, 개수는 로그인 없이도 따진다', async () => {
  const { requests } = await open({ person: null });
  await expect(requests.run(PLAIN, () => 1)).resolves.toBe(1);
  const room = (used: number) => requests.run({ ...PLAIN, room: { limit: 'vaults', used } }, () => used);
  await expect(room(0)).resolves.toBe(0);
  await expect(room(1)).rejects.toMatchObject({ code: 'needs_sign_in', blocked: { name: 'vaults' } });
});

it('실제 일의 실패는 그대로 나온다', async () => {
  const { requests } = await open();
  const error = new Error('디스크가 찼다');
  await expect(requests.run(EXPORT, () => Promise.reject(error))).rejects.toBe(error);
});

it('단계를 한 번 더하면 화면의 부탁과 에이전트의 도구에 모두 걸리고, 누구의 부탁인지 안다', async () => {
  const { services, requests } = await open();
  const gate = services.get(ICommandGate);
  const ran = vi.fn(async () => ({}));
  const tool = registerAgentTool({ id: 'test.write', title: '', description: '', input: { uri: z.string() }, output: {}, access: 'edit', say: { doing: '', done: '' }, run: ran });
  const seen: unknown[] = [];
  const remove = requests.use({
    name: '팀 거버넌스',
    after: REQUEST_STAGES.plan,
    run: ({ person, name, from, input }, { deny }) => {
      seen.push([name, from, input]);
      if (person?.role === 'viewer') deny({ code: 'role.viewer', message: '보기만 하는 사람입니다' });
    },
  });
  const call = (agentId: string) => gate.execute({ taskId: 't', agentId, command: 'test.write', input: { uri: '글.md' } });
  await expect(requests.run(PLAIN, () => 1)).rejects.toMatchObject({ code: 'denied', message: '보기만 하는 사람입니다' });
  await expect(call('main')).rejects.toMatchObject({ code: 'denied', message: '보기만 하는 사람입니다' });
  expect(seen).toEqual([['test.plain', 'window', undefined], ['test.write', 'agent', { uri: '글.md' }]]);
  expect(ran).not.toHaveBeenCalled();

  remove();
  await expect(call('main')).resolves.toEqual({});
  await expect(call('helper')).rejects.toThrow('보조는 문서와 파일을 고칠 수 없습니다');
  expect(ran).toHaveBeenCalledTimes(1);
  tool.dispose();
});

it('자리가 어긋난 단계는 더할 때 드러나고, 통로는 그대로다', async () => {
  const { requests } = await open();
  expect(() => requests.use({ name: '한도', after: '없는 단계', run: () => undefined })).toThrow('없는 단계');
  await expect(requests.run(EXPORT, () => 1)).resolves.toBe(1);
});

it('창에서 온 부탁은 기능이 아무것도 하지 않아도 통로를 지난다', async () => {
  const { requests } = await open({ plan: 'free' });
  const ipc = new IpcMainService({ run: (ask, work, options) => requests.run({ ...ask, from: 'window' }, work, options) });
  const handler = vi.fn(async () => ({}));
  const Fixed = defineRequest('test.fixed', {}, {}, { feature: 'export' });
  const ByInput = defineRequest('test.byInput', { add: z.number() }, {}, { feature: ({ add }) => (add > 0 ? 'marks' : null) });
  const ByRecord = defineRequest('test.byRecord', {});
  ipc.handle(Fixed, handler);
  ipc.handle(ByInput, handler);
  const saved = vi.fn();
  ipc.handle(ByRecord, async (_, { requireFeature }) => (await requireFeature('comments'), saved(), {}));

  const replies = new Map<number, IpcMessage>();
  const contents = { id: 1, mainFrame: {}, isDestroyed: () => false, send: (channel: string, { message }: { message: IpcMessage & { id: number } }) => channel === IPC_CHANNEL && replies.set(message.id, message) };
  ipc.addWindow(contents as never);
  let id = 0;
  const ask = async (name: string, input: unknown) => {
    const own = (id += 1);
    bus.receive!({ sender: contents, senderFrame: contents.mainFrame }, { peer: 'workbench', message: { type: 'request', id: own, name, input } });
    await vi.waitFor(() => expect(replies.has(own)).toBe(true));
    return (replies.get(own) as { error?: { code: string } }).error?.code ?? 'ok';
  };
  expect(await ask('test.fixed', {})).toBe('needs_plan');
  expect(await ask('test.byInput', { add: 1 })).toBe('needs_plan');
  expect(handler).not.toHaveBeenCalled();
  expect(await ask('test.byInput', { add: 0 })).toBe('ok');
  expect(await ask('test.byRecord', {})).toBe('needs_plan');
  expect(saved).not.toHaveBeenCalled();
  ipc.dispose();
});

it('따진 부탁은 단계까지 재고, 막힌 것은 고장이 아니라 까닭으로 남는다', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dd-request-'));
  const host = createTelemetryHost({ folder, attributes: {} });
  const { requests } = await open({ plan: 'free', telemetry: host.service });
  await requests.run(EXPORT, () => 1).catch(() => undefined);
  await requests.run(PLAIN, () => 1);
  await host.dispose();
  const file = join(folder, 'request', 'records.jsonl');
  const spans = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as TelemetryRecord).filter((record): record is SpanRecord => record.kind === 'span');
  expect(spans.map(({ name }) => name).sort()).toEqual(['request', 'request.login', 'request.plan', 'request.team']);
  expect(spans.find(({ name }) => name === 'request')!.attributes).toMatchObject({ request: 'test.export', from: 'window', feature: 'export', stopped: 'plan.required' });
  expect(existsSync(join(folder, 'errors', 'records.jsonl'))).toBe(false);
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
