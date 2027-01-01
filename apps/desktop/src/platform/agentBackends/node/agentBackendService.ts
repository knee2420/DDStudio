import type { TaskId } from 'contracts';
import { mkdir } from 'node:fs/promises';
import { z } from 'zod';
import { Sequencer } from '../../../base/common/async';
import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable } from '../../../base/common/lifecycle';
import { ITaskHostService } from '../../agentTasks/common/agentTasks';
import { IRequestPipeline } from '../../pipeline/common/requestPipeline';
import { IEnvironmentService } from '../../environment/common/environment';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { ISecretStorage } from '../../secrets/common/secrets';
import { IDatabase } from '../../storage/common/storage';
import {
  BackendAccountState, BackendCheck, BackendEffort, BackendModel, MODEL_LABEL as MODEL, BackendsChanged, ConfigureBackend, DayUsage, GetBackends, IAgentBackendHostService, RefreshQuota, SelectBackend, SetBackendSecret, BackendInfo,
  type BackendId, type BackendLaunch, type BackendReport, type BackendsState, type BackendUse,
} from '../common/agentBackends';
import { getAgentBackend, getAgentBackends, type BackendDefinition } from '../common/backendRegistry';
import { addUse } from '../common/usage';

const RECORD = 'agent.backends';
/** 프로그램을 띄워 묻는 데 몇 초 걸린다 */
const QUOTA_TIMEOUT = 30_000;
/** 탭을 여닫을 때마다 묻지 않는다 */
const QUOTA_FRESH = 30_000;
const secretName = (id: BackendId) => `agentBackend.${id}`;

const SavedBackend = z.object({
  fields: z.record(z.string(), z.string()).default({}),
  model: z.string().nullable().default(null),
  effort: z.string().nullable().default(null),
  /** 서버가 알려 준 모델 */
  models: z.array(BackendModel).default([]),
  /** 서버가 알려 준 추론 강도 */
  efforts: z.array(BackendEffort).default([]),
  account: BackendAccountState.nullable().default(null),
  check: BackendCheck.nullable().default(null),
  quota: BackendInfo.shape.quota.default(null),
  context: BackendInfo.shape.context.default(null),
  usage: z.array(DayUsage).default([]),
});
type SavedBackend = z.infer<typeof SavedBackend>;
const Saved = z.object({ selectedId: z.string().nullable().default(null), backends: z.record(z.string(), SavedBackend).default({}) });
type Saved = z.infer<typeof Saved>;
const EMPTY = SavedBackend.parse({});

/** 연결의 주인. 고른 것과 쓴 양은 DB에, 키는 잠근 보관함에 둔다 */
class AgentBackendHostService extends Disposable implements IAgentBackendHostService {
  private readonly launched = this.register(new Emitter<{ taskId: TaskId; launch: BackendLaunch }>());
  readonly onDidLaunch = this.launched.event;
  private readonly used = this.register(new Emitter<BackendUse>());
  readonly onDidUse = this.used.event;
  private readonly sequence = new Sequencer();
  private loaded: Promise<Saved> | null = null;
  /** 남은 양을 읽는 형편. 껐다 켜면 잊는다 */
  private readonly readings = new Map<BackendId, { state: BackendInfo['quotaReading']; at: number; again: boolean }>();
  private readonly running = new Map<TaskId, BackendId>();
  private readonly closing = new AbortController();

  constructor(
    private readonly channel: IWindowChannel,
    private readonly database: IDatabase,
    private readonly secrets: ISecretStorage,
    private readonly environment: IEnvironmentService,
    private readonly tasks: ITaskHostService,
    private readonly requests: IRequestPipeline,
  ) {
    super();
    this.register(channel.handle(GetBackends, async () => ({ state: await this.describe() })));
    this.register(
      channel.handle(SelectBackend, async ({ id }) => {
        if (id !== null) await this.requirePlan(id);
        return { state: await this.change((saved) => ({ ...saved, selectedId: id })) };
      }),
    );
    this.register(
      channel.handle(ConfigureBackend, async ({ id, fields, model, effort }) => {
        const known = this.define(id).fields.map((field) => field.id);
        if (Object.keys(fields).some((field) => !known.includes(field))) throw new AppError('invalid', '이 연결에 없는 칸입니다');
        // 바꾸기 전에 확인한 것은 이제 맞지 않다
        return { state: await this.changeOne(id, (saved) => ({ ...saved, fields: { ...saved.fields, ...fields }, model: model === undefined ? saved.model : model, effort: effort === undefined ? saved.effort : effort, ...(Object.keys(fields).length > 0 && { check: null, quota: null, models: [], efforts: [], account: null }) })) };
      }),
    );
    this.register(
      channel.handle(SetBackendSecret, async ({ id, value }) => {
        if (this.define(id).secret === null) throw new AppError('invalid', '키를 쓰지 않는 연결입니다');
        await (value === null ? this.secrets.delete(secretName(id)) : this.secrets.set(secretName(id), value));
        return { state: await this.changeOne(id, (saved) => ({ ...saved, check: null, quota: null })) };
      }),
    );
    this.register(
      channel.handle(RefreshQuota, async ({ id }) => {
        this.define(id);
        // 이어진 적 없는 프로그램은 탭을 열었다고 띄우지 않는다
        const isConnected = (await this.load()).backends[id]?.check?.ok === true;
        if (isConnected && Date.now() - (this.readings.get(id)?.at ?? 0) > QUOTA_FRESH) this.readQuota(id);
        return {};
      }),
    );
    this.register(
      tasks.onDidEnd(({ taskId }) => {
        const id = this.running.get(taskId);
        if (this.running.delete(taskId) && id !== undefined) this.readQuota(id);
      }),
    );
    this.register(toDisposable(() => this.closing.abort()));
  }

  async launch(taskId: TaskId): Promise<BackendLaunch | null> {
    this.tasks.requireRunning(taskId);
    const launch = await this.current();
    if (launch) {
      this.running.set(taskId, launch.backendId);
      this.launched.fire({ taskId, launch });
    }
    return launch;
  }

  async current(): Promise<BackendLaunch | null> {
    const { agentProvider } = this.environment;
    if (agentProvider !== null) return { backendId: agentProvider, provider: agentProvider, model: null, fields: {}, secret: null, price: null, workFolder: await this.makeWorkFolder() };
    const { selectedId } = await this.load();
    return selectedId === null || !getAgentBackend(selectedId) ? null : this.prepare(selectedId, 'run');
  }

  async prepare(id: BackendId, purpose: 'run' | 'check'): Promise<BackendLaunch> {
    const definition = await this.requirePlan(id);
    const saved = (await this.load()).backends[id] ?? EMPTY;
    const { missing: all } = await this.describeOne(definition, saved);
    // 고를 수 있는 모델은 확인해야 나오기도 한다
    const missing = purpose === 'check' ? all.filter((label) => label !== MODEL) : all;
    if (missing.length > 0) throw new AppError('needs_login', `${definition.title}에 아직 넣지 않은 것이 있습니다: ${missing.join(', ')}`, { hint: '에이전트 설정에서 넣어 주세요' });
    const model = modelOf(definition, saved);
    const { effort } = effortState(definition, saved, model);
    return {
      backendId: id,
      provider: definition.provider,
      model,
      effort,
      fields: fieldsOf(definition, saved),
      secret: definition.secret ? await this.secrets.get(secretName(id)) : null,
      price: definition.models.find((each) => each.id === model)?.price ?? null,
      workFolder: await this.makeWorkFolder(),
    };
  }

  async use(use: BackendUse): Promise<void> {
    this.used.fire(use);
    const now = Date.now();
    if (getAgentBackend(use.backendId)) {
      await this.changeOne(use.backendId, (saved) => ({
        ...saved,
        // 남은 양만 알려 온 것은 부른 것으로 세지 않는다
        usage: use.durationMs === null ? saved.usage : addUse(saved.usage, use, now),
        quota: use.meters ? { meters: use.meters, at: now } : saved.quota,
        context: use.context ? { ...use.context, at: now } : saved.context,
      }));
    }
    await this.tasks.update(use.taskId, (state) => ({ ...state, run: { ...state.run, usage: { minutes: use.minutes, rounds: use.rounds, cost: state.run.usage.cost + (use.cost ?? 0) } } }));
  }

  async count(id: BackendId, use: Pick<BackendUse, 'tokens' | 'cost'>): Promise<void> {
    if (getAgentBackend(id)) await this.changeOne(id, (saved) => ({ ...saved, usage: addUse(saved.usage, use, Date.now()) }));
  }

  async checked(id: BackendId, result: { ok: true; report: BackendReport } | { ok: false; message: string }): Promise<BackendsState> {
    const at = Date.now();
    // 따로 읽는 길이 있으면, 이번에 오지 않았다고 알려 주지 않는 것으로 적지 않는다
    const canRead = this.define(id).readQuota !== undefined;
    const needsLogin = result.ok && result.report.account?.state === 'needs_login';
    const state = await this.changeOne(id, (saved) =>
      result.ok
        ? needsLogin
          ? { ...saved, check: { ok: false, message: '계정 로그인이 필요합니다', at }, account: result.report.account ?? null, models: [], efforts: [], quota: null }
          : { ...saved, check: { ok: true, message: result.report.name ?? '이어졌습니다', at }, account: result.report.account ?? saved.account ?? null, models: result.report.models, efforts: result.report.efforts ?? [], effort: saved.effort ?? result.report.effort ?? null, quota: result.report.meters === null && canRead ? saved.quota : { meters: result.report.meters ?? [], at } }
        : { ...saved, check: { ok: false, message: result.message, at } },
    );
    if (result.ok && !needsLogin) this.readQuota(id);
    return state;
  }

  /** 뒤에서 읽는다. 읽는 중에 또 부르면 끝난 뒤 한 번만 더 읽는다. 못 읽어도 앞의 값은 둔다 */
  private readQuota(id: BackendId): void {
    const definition = getAgentBackend(id);
    if (!definition?.readQuota || this.closing.signal.aborted) return;
    const current = this.readings.get(id);
    if (current?.state === 'reading') return void (current.again = true);
    const reading = { state: 'reading' as BackendInfo['quotaReading'], at: Date.now(), again: false };
    this.readings.set(id, reading);
    void (async () => {
      try {
        const fields = fieldsOf(definition, (await this.load()).backends[id] ?? EMPTY);
        await this.announce();
        const meters = await definition.readQuota!({ fields, workFolder: await this.makeWorkFolder(), signal: AbortSignal.any([this.closing.signal, AbortSignal.timeout(QUOTA_TIMEOUT)]) });
        reading.state = 'idle';
        reading.at = Date.now();
        const isSame = (saved: SavedBackend) => JSON.stringify(fieldsOf(definition, saved)) === JSON.stringify(fields);
        // 읽는 사이에 명령을 바꿨으면 남의 값이다
        await this.changeOne(id, (saved) => (isSame(saved) ? { ...saved, quota: meters ? { meters: [...meters], at: reading.at } : (saved.quota ?? { meters: [], at: reading.at }) } : saved));
      } catch {
        if (this.closing.signal.aborted) return;
        reading.state = 'failed';
        await this.announce();
      }
      if (reading.again) this.readQuota(id);
    })().catch(onUnexpectedError);
  }

  private define(id: BackendId): BackendDefinition {
    const definition = getAgentBackend(id);
    if (!definition) throw new AppError('not_found', '없는 연결입니다');
    return definition;
  }
  /** 연결의 종류마다 되는 요금제가 다르다 */
  private requirePlan(id: BackendId): Promise<BackendDefinition> {
    const definition = this.define(id);
    return this.requests.run({ name: 'agentBackends.use', from: 'host', feature: definition.kind === 'acp' ? 'backend.acp' : 'backend.api' }, () => definition);
  }
  private async makeWorkFolder(): Promise<string> {
    await mkdir(this.environment.agentWorkPath, { recursive: true });
    return this.environment.agentWorkPath;
  }
  private load(): Promise<Saved> {
    this.loaded ??= this.database.records.settings.get(RECORD).then((found) => Saved.safeParse(found ?? {}).data ?? Saved.parse({}));
    this.loaded.catch(() => (this.loaded = null));
    return this.loaded;
  }
  private changeOne(id: BackendId, change: (saved: SavedBackend) => SavedBackend): Promise<BackendsState> {
    return this.change((saved) => ({ ...saved, backends: { ...saved.backends, [id]: change(saved.backends[id] ?? EMPTY) } }));
  }
  private change(change: (saved: Saved) => Saved): Promise<BackendsState> {
    return this.sequence.run(RECORD, async () => {
      const next = change(await this.load());
      await this.database.records.settings.put({ id: RECORD, workspaceId: '', keys: {}, body: next });
      this.loaded = Promise.resolve(next);
      return this.announce();
    });
  }
  private async announce(): Promise<BackendsState> {
    const state = await this.describe();
    this.channel.notify(BackendsChanged, { state });
    return state;
  }

  private async describe(): Promise<BackendsState> {
    const saved = await this.load();
    return {
      selectedId: saved.selectedId !== null && getAgentBackend(saved.selectedId) ? saved.selectedId : null,
      forced: this.environment.agentProvider,
      backends: await Promise.all(getAgentBackends().map((definition) => this.describeOne(definition, saved.backends[definition.id] ?? EMPTY))),
    };
  }
  private async describeOne(definition: BackendDefinition, saved: SavedBackend): Promise<BackendInfo> {
    const { id, title, kind, detail } = definition;
    const values = fieldsOf(definition, saved);
    const secret = definition.secret && { ...definition.secret, isSet: await this.secrets.has(secretName(id)) };
    const model = modelOf(definition, saved);
    const missing = [
      ...definition.fields.filter((field) => field.required && !values[field.id]).map((field) => field.label),
      ...(secret?.required && !secret.isSet ? [secret.label] : []),
      ...(definition.needsModel && model === null ? [MODEL] : []),
    ];
    const listed = listedModelsOf(definition, saved);
    const { efforts, effort } = effortState(definition, saved, model);
    return {
      id, title, kind, detail, secret, model, efforts, effort, missing,
      presets: [...(definition.presets?.() ?? [])],
      account: saved.account,
      fields: definition.fields.map((field) => ({ id: field.id, label: field.label, placeholder: field.placeholder, required: field.required, value: values[field.id] ?? '' })),
      // 고른 것이 목록에서 사라져도 무엇을 골랐는지는 보인다
      models: model === null || listed.some((each) => each.id === model) ? listed : [{ id: model, label: model }, ...listed],
      check: saved.check, quota: saved.quota, quotaReading: this.readings.get(id)?.state ?? 'idle', context: saved.context, usage: saved.usage,
    };
  }
}

const fieldsOf = (definition: BackendDefinition, saved: SavedBackend): Record<string, string> => Object.fromEntries(definition.fields.map((field) => [field.id, (saved.fields[field.id] ?? field.initial ?? '').trim()]));
const modelOf = (definition: BackendDefinition, saved: SavedBackend): string | null => saved.model ?? (definition.needsModel ? (definition.models[0]?.id ?? null) : null);
const listedModelsOf = (definition: BackendDefinition, saved: SavedBackend): BackendModel[] =>
  saved.models.length > 0 ? saved.models : definition.models.map(({ id, label, efforts }) => ({ id, label, ...(efforts && { efforts }) }));
function effortState(definition: BackendDefinition, saved: SavedBackend, model: string | null): { efforts: BackendEffort[]; effort: string | null } {
  const listed = listedModelsOf(definition, saved);
  const modelEfforts = model !== null ? listed.find((each) => each.id === model)?.efforts : undefined;
  const efforts = modelEfforts && modelEfforts.length > 0 ? modelEfforts : saved.efforts;
  const effort = saved.effort !== null && (efforts.length === 0 || efforts.some((each) => each.id === saved.effort)) ? saved.effort : null;
  return { efforts, effort };
}

registerSingleton(IAgentBackendHostService, AgentBackendHostService, [IWindowChannel, IDatabase, ISecretStorage, IEnvironmentService, ITaskHostService, IRequestPipeline]);
