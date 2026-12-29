import type { WorkspaceInfo } from 'contracts';
import type { Measurement } from 'telemetry';
import { Emitter } from '../../../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { isAppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { CreateWorkspace, ForgetWorkspace, GetWorkspace, ListWorkspaces, PickWorkspace, PickWorkspacePlace, RelinkWorkspace, RelocateWorkspace, ReopenWorkspace, type WorkspaceEntry } from '../../../../platform/workspaces/common/workspaces';
import { APP_FLOW, ITelemetryService, WORKSPACE_FLOW } from '../../../../platform/telemetry/common/telemetry';
import { WorkspaceOpenKey } from '../../../common/contextkeys';
import { IWorkspaceService, OpenWorkspace, type WorkspaceState } from '../common/workspace';

class WorkspaceService extends Disposable implements IWorkspaceService {
  readonly state = new ObservableValue<WorkspaceState>({ ready: false, current: null, recent: [] });
  private readonly opened = this.register(new Emitter<WorkspaceInfo>());
  readonly onDidOpen = this.opened.event;
  private readonly participants = new Set<() => Promise<void>>();
  private readonly warnings = new Set<() => string | null>();
  switching = false;

  constructor(
    private readonly channel: IContractChannel,
    private readonly contextKeys: IContextKeyService,
    private readonly telemetry: ITelemetryService,
    private readonly dialogs: IDialogService,
    private readonly entitlements: IEntitlementService,
  ) {
    super();
  }

  onWillLeave(participant: () => Promise<void>): IDisposable {
    this.participants.add(participant);
    return toDisposable(() => this.participants.delete(participant));
  }

  addLeaveWarning(warning: () => string | null): IDisposable {
    this.warnings.add(warning);
    return toDisposable(() => this.warnings.delete(warning));
  }

  async restore(): Promise<void> {
    const { workspace } = await this.refresh(APP_FLOW);
    if (workspace) this.opened.fire(workspace);
    // 폴더를 고르는 화면이 끝이다. 열린 폴더가 있으면 파일 목록이 보일 때 끝난다
    else this.telemetry.flows.finish(APP_FLOW);
  }

  /** 요금제가 허락한 수를 넘으면 안내하고 그만둔다. 실제로 막는 것은 본체다 */
  private async withRoom<T>(work: () => Promise<T | null>): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      if (!isAppError(error, 'needs_plan', 'needs_sign_in')) throw error;
      this.entitlements.explain('vaults');
      return null;
    }
  }

  open(id: string | null): Promise<WorkspaceInfo | null> {
    return this.withRoom(() => this.openOne(id));
  }
  create(name: string): Promise<WorkspaceInfo | null> {
    return this.withRoom(() => this.createOne(name));
  }
  private async openOne(id: string | null): Promise<WorkspaceInfo | null> {
    if (id !== null) return this.enter(id);
    const picked = await this.pick((picking) => picking.measure('workspace.dialog', () => this.channel.call(PickWorkspace, {})));
    return picked && this.enter(picked.id, picked);
  }
  private async createOne(name: string): Promise<WorkspaceInfo | null> {
    // 만들고 나서 그만두면 빈 폴더가 남는다. 그래서 먼저 묻는다
    if (!(await this.mayLeave())) return null;
    const made = await this.pick((picking) => picking.measure('workspace.dialog', () => this.channel.call(CreateWorkspace, { name })));
    return made && this.enter(made.id, { ...made, asked: true });
  }
  async list(): Promise<WorkspaceEntry[]> {
    return (await this.channel.call(ListWorkspaces, {})).workspaces;
  }
  rename(id: string, name: string): Promise<WorkspaceInfo | null> {
    return this.relocate(id, name);
  }
  async move(id: string): Promise<WorkspaceInfo | null> {
    return (await this.channel.call(PickWorkspacePlace, { id })).picked ? this.relocate(id, null) : null;
  }
  async relink(id: string): Promise<WorkspaceInfo | null> {
    const { workspace } = await this.channel.call(RelinkWorkspace, { id });
    if (workspace) this.renamed(workspace);
    return workspace;
  }
  async forget(id: string): Promise<void> {
    await this.channel.call(ForgetWorkspace, { id });
    this.state.update((state) => ({ ...state, recent: state.recent.filter((item) => item.id !== id) }));
  }

  /** 사람이 고르는 시간은 여는 시간에 넣지 않는다. 고른 뒤부터 잰다 */
  private async pick(ask: (picking: Measurement) => Promise<{ workspace: WorkspaceInfo | null; pickedAt: number }>) {
    const picking = this.telemetry.start('workspace.pick');
    try {
      const { workspace, pickedAt } = await ask(picking);
      picking.end();
      return workspace && { id: workspace.id, at: pickedAt, parent: picking };
    } catch (error) {
      picking.fail(error);
      throw error;
    }
  }

  private async relocate(id: string, name: string | null): Promise<WorkspaceInfo | null> {
    const work = async () => (await this.channel.call(RelocateWorkspace, { id, name })).workspace;
    // 열려 있으면 본체가 잠깐 닫았다가 다시 연다. 화면도 쓰던 것을 저장하고 다시 편다
    if (this.state.get().current?.id === id) return (await this.mayLeave({ title: '작업 폴더를 옮길까요?', confirm: '멈추고 옮기기' })) ? this.swap('workspace.relocate', work) : null;
    const workspace = await work();
    this.renamed(workspace);
    return workspace;
  }
  private renamed(workspace: WorkspaceInfo): void {
    this.state.update((state) => ({ ...state, recent: state.recent.map((item) => (item.id === workspace.id ? workspace : item)) }));
  }

  private async mayLeave(ask = { title: '다른 작업 폴더로 갈까요?', confirm: '멈추고 가기' }): Promise<boolean> {
    if (!this.state.get().current) return true;
    const warnings = [...this.warnings].flatMap((warning) => warning() ?? []);
    return warnings.length === 0 || this.dialogs.confirm({ ...ask, detail: warnings.join('\n') });
  }

  private async enter(id: string, { at, parent, asked = false }: { at?: number; parent?: Measurement; asked?: boolean } = {}): Promise<WorkspaceInfo | null> {
    const before = this.state.get().current;
    // 같은 폴더를 다시 골랐으면 하던 일을 그대로 둔다
    if (before?.id === id) return before;
    if (!asked && !(await this.mayLeave())) return null;
    return this.swap('workspace.open', async () => (await this.channel.call(ReopenWorkspace, { id })).workspace, { ...(at !== undefined && { at }), ...(parent && { parent }) });
  }

  /** 쓰던 것을 정리하고 나왔다가 다시 편다 */
  private async swap(name: string, work: () => Promise<WorkspaceInfo>, start: { at?: number; parent?: Measurement } = {}): Promise<WorkspaceInfo> {
    const { flows } = this.telemetry;
    const before = this.state.get().current;
    flows.begin(WORKSPACE_FLOW, name, start);
    try {
      await flows.within(WORKSPACE_FLOW).measure('workspace.leave', () => this.leave());
      this.switching = true;
      const workspace = await flows.within(WORKSPACE_FLOW).measure('workspace.reopen', work).catch((error: unknown) => {
        // 이미 정리하고 나왔으므로, 있던 폴더를 다시 편다
        this.switching = false;
        if (before) this.opened.fire(before);
        throw error;
      });
      await this.refresh(WORKSPACE_FLOW);
      this.opened.fire(workspace);
      return workspace;
    } catch (error) {
      flows.fail(WORKSPACE_FLOW, error);
      throw error;
    } finally {
      this.switching = false;
    }
  }

  private async leave(): Promise<void> {
    for (const participant of this.participants) await participant();
  }

  private async refresh(flow: string) {
    const found = await this.telemetry.flows.within(flow).measure('workspace.refresh', () => this.channel.call(GetWorkspace, {}));
    this.contextKeys.set(WorkspaceOpenKey, found.workspace !== null);
    this.state.set({ ready: true, current: found.workspace, recent: found.recent });
    return found;
  }
}
registerSingleton(IWorkspaceService, WorkspaceService, [IWorkbenchChannel, IContextKeyService, ITelemetryService, IDialogService, IEntitlementService]);

registerAction(
  OpenWorkspace,
  { title: '작업 폴더 열기', icon: 'folder-open', keybinding: 'Ctrl+O', menus: [{ id: MenuId.AppFile, group: '1_open', order: 1 }, { id: MenuId.Workspace, group: '1_open', order: 1 }] },
  async (accessor, input) => ({ workspace: await accessor.get(IWorkspaceService).open(input?.id ?? null) }),
);
