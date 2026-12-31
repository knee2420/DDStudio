import { AgentId, TaskId } from 'contracts';
import { z } from 'zod';
import type { Event } from '../../../base/common/event';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../ipc/common/ipc';

// 에이전트를 무엇으로 돌릴지. 목록은 등록표(backendRegistry)에서, 고른 것과 쓴 양은 workbench 본체에서 온다

export const BackendId = z.string().min(1);
export type BackendId = z.infer<typeof BackendId>;

/** 남은 양 하나. 알려 주지 않은 값은 null이다. null은 0도 무제한도 아니다 */
export const BackendMeter = z.object({
  id: z.string(),
  label: z.string(),
  /** 0에서 100. 넘겨 쓰면 100보다 클 수 있다 */
  usedPercent: z.number().nullable().default(null),
  remaining: z.number().nullable().default(null),
  limit: z.number().nullable().default(null),
  unit: z.string().nullable().default(null),
  /** 다시 차는 때 */
  resetsAt: z.number().nullable().default(null),
});
export type BackendMeter = z.infer<typeof BackendMeter>;

export const Tokens = z.object({ input: z.number().default(0), output: z.number().default(0), cached: z.number().default(0), reasoning: z.number().default(0) });
export type Tokens = z.infer<typeof Tokens>;

/** 하루 동안 쓴 것. 앱이 센 값이다 */
export const DayUsage = z.object({
  /** 2026-12-28 */
  day: z.string(),
  calls: z.number(),
  tokens: Tokens,
  /** 모델의 값으로 셈한 어림. 값을 아는 것만 더한다 */
  cost: z.number(),
  /** 값을 모르는 모델을 부른 횟수 */
  unpricedCalls: z.number(),
});
export type DayUsage = z.infer<typeof DayUsage>;

/** `missing`에 모델이 없다고 적을 때의 이름 */
export const MODEL_LABEL = '모델';
export const BackendEffort = z.object({ id: z.string(), label: z.string() });
export type BackendEffort = z.infer<typeof BackendEffort>;
export const BackendModel = z.object({
  id: z.string(),
  label: z.string(),
  efforts: z.array(BackendEffort).optional(),
});
export type BackendModel = z.infer<typeof BackendModel>;
export const BackendPreset = z.object({
  id: z.string(),
  title: z.string(),
  command: z.string(),
  description: z.string(),
  installed: z.boolean(),
  installHint: z.string().optional(),
});
export type BackendPreset = z.infer<typeof BackendPreset>;
export const BackendAuthMethod = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  kind: z.enum(['agent', 'terminal']),
});
export type BackendAuthMethod = z.infer<typeof BackendAuthMethod>;
export const BackendAccountState = z.object({
  state: z.enum(['ready', 'needs_login', 'unknown']),
  accountLabel: z.string().nullable(),
  accountEmail: z.string().nullable(),
  methods: z.array(BackendAuthMethod).default([]),
  canSignOut: z.boolean().default(false),
});
export type BackendAccountState = z.infer<typeof BackendAccountState>;

/** 「확인하기」의 결과 */
export const BackendCheck = z.object({
  ok: z.boolean(),
  /** 이어진 것의 이름이나, 안 된 까닭 */
  message: z.string(),
  at: z.number(),
});
export type BackendCheck = z.infer<typeof BackendCheck>;

export const BackendInfo = z.object({
  id: BackendId,
  title: z.string(),
  /** api는 내 키로, acp는 내 구독이 든 다른 에이전트로, server는 회사 서버로 */
  kind: z.enum(['api', 'acp', 'server']),
  detail: z.string(),
  fields: z.array(z.object({ id: z.string(), label: z.string(), placeholder: z.string(), value: z.string(), required: z.boolean() })),
  /** 값은 오지 않는다. 넣었는지만 안다 */
  secret: z.object({ label: z.string(), required: z.boolean(), isSet: z.boolean() }).nullable(),
  models: z.array(BackendModel),
  model: z.string().nullable(),
  efforts: z.array(BackendEffort).default([]),
  effort: z.string().nullable().default(null),
  presets: z.array(BackendPreset).default([]),
  account: BackendAccountState.nullable().default(null),
  /** 비어 있는 것의 이름. 모두 채웠으면 빈 배열이고, 그래야 고를 수 있다 */
  missing: z.array(z.string()),
  check: BackendCheck.nullable(),
  /** 남은 양. null이면 아직 모르고, meters가 비었으면 서버가 알려 주지 않는다 */
  quota: z.object({ meters: z.array(BackendMeter), at: z.number() }).nullable(),
  /** 남은 양을 지금 읽고 있는지, 마지막에 읽지 못했는지 */
  quotaReading: z.enum(['idle', 'reading', 'failed']),
  /** 마지막 대화가 차지한 크기. 남은 양과는 다른 것이다 */
  context: z.object({ used: z.number(), size: z.number(), at: z.number() }).nullable(),
  /** 최근 것이 앞 */
  usage: z.array(DayUsage),
});
export type BackendInfo = z.infer<typeof BackendInfo>;

export const BackendsState = z.object({
  /** 다음에 맡길 일에 쓸 것 */
  selectedId: BackendId.nullable(),
  /** 켤 때 정해 준 것으로만 돈다. 시험과 개발에서만 */
  forced: z.string().nullable(),
  backends: z.array(BackendInfo),
});
export type BackendsState = z.infer<typeof BackendsState>;

const State = { state: BackendsState };
export const GetBackends = defineRequest('workbench.agentBackends.get', {}, State);
/** 도는 일은 시작할 때의 것으로 끝낸다. 다음 일부터 바뀐다 */
export const SelectBackend = defineRequest('workbench.agentBackends.select', { id: BackendId.nullable() }, State);
export const ConfigureBackend = defineRequest('workbench.agentBackends.configure', { id: BackendId, fields: z.record(z.string(), z.string()).default({}), model: z.string().nullable().optional(), effort: z.string().nullable().optional() }, State);
/** 키는 화면에서 본체로만 간다. null이면 지운다 */
export const SetBackendSecret = defineRequest('workbench.agentBackends.setSecret', { id: BackendId, value: z.string().trim().min(1).nullable() }, State);
/** 정말 이어지는지 본다. 일은 시키지 않는다 */
export const CheckBackend = defineRequest('workbench.agentBackends.check', { id: BackendId }, State);
export const SignInBackend = defineRequest('workbench.agentBackends.signIn', { id: BackendId, methodId: z.string() }, State);
export const SignOutBackend = defineRequest('workbench.agentBackends.signOut', { id: BackendId }, State);
/** 남은 양을 새로 읽게 한다. 기다리지 않는다. 읽는 것과 읽은 것은 `BackendsChanged`로 온다 */
export const RefreshQuota = defineRequest('workbench.agentBackends.refreshQuota', { id: BackendId }, {});
export const BackendsChanged = defineNotice('workbench.agentBackends.changed', State);

/** agent 본체가 연결 하나를 켜는 데 필요한 모든 것 */
export const BackendLaunch = z.object({
  backendId: BackendId,
  /** agent 본체에 등록한 이름 */
  provider: z.string(),
  model: z.string().nullable(),
  effort: z.string().nullable().optional(),
  fields: z.record(z.string(), z.string()),
  secret: z.string().nullable(),
  /** 백만 토큰의 값(달러). 모르면 null */
  price: z.object({ input: z.number(), output: z.number() }).nullable(),
  /** 다른 에이전트를 띄울 빈 폴더. 작업 폴더를 직접 만지지 못하게 한다 */
  workFolder: z.string(),
});
export type BackendLaunch = z.infer<typeof BackendLaunch>;

/** agent 본체가 확인한 것 */
export const BackendReport = z.object({
  name: z.string().nullable().default(null),
  models: z.array(BackendModel).default([]),
  efforts: z.array(BackendEffort).optional(),
  effort: z.string().nullable().optional(),
  account: BackendAccountState.nullable().optional(),
  /** null이면 이 서버는 알려 주지 않는다 */
  meters: z.array(BackendMeter).nullable().default(null),
});
export type BackendReport = z.infer<typeof BackendReport>;

/** 모델을 한 번 부를 때마다 쓴 양 */
export const BackendUse = z.object({
  taskId: TaskId,
  agentId: AgentId,
  backendId: BackendId,
  model: z.string().nullable(),
  /** 세지 못했으면 null */
  tokens: Tokens.nullable().default(null),
  cost: z.number().nullable().default(null),
  /** 부른 때부터 끝날 때까지 */
  durationMs: z.number().nullable().default(null),
  firstChunkMs: z.number().nullable().default(null),
  /** 단계로 나눠 주지 않아 부탁 하나의 합계다. 도구가 쓴 시간도 들어 있다 */
  wholeTurn: z.boolean().default(false),
  /** 이 일이 지금까지 쓴 시간 */
  minutes: z.number(),
  rounds: z.number(),
  meters: z.array(BackendMeter).nullable().default(null),
  context: z.object({ used: z.number(), size: z.number() }).nullable().default(null),
});
export type BackendUse = z.infer<typeof BackendUse>;

export const IAgentBackendHostService = createServiceIdentifier<IAgentBackendHostService>('agentBackendHostService');
export interface IAgentBackendHostService {
  readonly onDidLaunch: Event<{ taskId: TaskId; launch: BackendLaunch }>;
  readonly onDidUse: Event<BackendUse>;
  /** 이 일을 돌릴 연결. 고르지 않았으면 null, 덜 채웠으면 `needs_login` */
  launch(taskId: TaskId): Promise<BackendLaunch | null>;
  /** 지금 고른 연결. 고르지 않았으면 null, 덜 채웠으면 `needs_login` */
  current(): Promise<BackendLaunch | null>;
  /** 덜 채웠으면 `needs_login`. 확인만 할 때는 모델이 없어도 된다 */
  prepare(id: BackendId, purpose: 'run' | 'check'): Promise<BackendLaunch>;
  use(use: BackendUse): Promise<void>;
  /** 일이 아닌 짧은 물음이 쓴 양 */
  count(id: BackendId, use: Pick<BackendUse, 'tokens' | 'cost'>): Promise<void>;
  checked(id: BackendId, result: { ok: true; report: BackendReport } | { ok: false; message: string }): Promise<BackendsState>;
}
