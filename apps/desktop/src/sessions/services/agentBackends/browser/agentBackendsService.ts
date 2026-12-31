import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable, ObservableValue } from '../../../../base/common/observable';
import { BackendsChanged, CheckBackend, ConfigureBackend, GetBackends, RefreshQuota, SelectBackend, SetBackendSecret, SignInBackend, SignOutBackend, type BackendId, type BackendsState } from '../../../../platform/agentBackends/common/agentBackends';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IAgentBackendsService } from '../common/agentBackends';

class AgentBackendsService extends Disposable implements IAgentBackendsService {
  readonly state = new ObservableValue<BackendsState | null>(null);
  readonly selected = mapObservable(this.state, (state) => state?.backends.find(({ id }) => id === state.selectedId) ?? null);
  readonly checking = new ObservableValue<ReadonlySet<BackendId>>(new Set());

  constructor(private readonly channel: IContractChannel) {
    super();
    this.register(channel.on(BackendsChanged, ({ state }) => this.state.set(state)));
    // 그사이 바뀐 소식이 먼저 왔으면 그것이 새것이다
    void channel.call(GetBackends, {}).then(({ state }) => this.state.get() ?? this.state.set(state), onUnexpectedError);
  }

  async select(id: BackendId | null): Promise<void> {
    await this.channel.call(SelectBackend, { id });
  }
  async configure(id: BackendId, change: { fields?: Record<string, string>; model?: string | null; effort?: string | null }): Promise<void> {
    await this.channel.call(ConfigureBackend, { id, ...change });
  }
  async setSecret(id: BackendId, value: string | null): Promise<void> {
    await this.channel.call(SetBackendSecret, { id, value });
  }
  async refreshQuota(id: BackendId): Promise<void> {
    await this.channel.call(RefreshQuota, { id });
  }
  async check(id: BackendId): Promise<void> {
    if (this.checking.get().has(id)) return;
    this.checking.update((ids) => new Set(ids).add(id));
    try {
      await this.channel.call(CheckBackend, { id });
    } finally {
      this.checking.update((ids) => new Set([...ids].filter((each) => each !== id)));
    }
  }
  async signIn(id: BackendId, methodId: string): Promise<void> {
    if (this.checking.get().has(id)) return;
    this.checking.update((ids) => new Set(ids).add(id));
    try {
      await this.channel.call(SignInBackend, { id, methodId });
    } finally {
      this.checking.update((ids) => new Set([...ids].filter((each) => each !== id)));
    }
  }
  async signOut(id: BackendId): Promise<void> {
    if (this.checking.get().has(id)) return;
    this.checking.update((ids) => new Set(ids).add(id));
    try {
      await this.channel.call(SignOutBackend, { id });
    } finally {
      this.checking.update((ids) => new Set([...ids].filter((each) => each !== id)));
    }
  }
}
registerSingleton(IAgentBackendsService, AgentBackendsService, [IWorkbenchChannel]);
