import type { WorkspaceInfo } from 'contracts';
import type { Measurement } from 'telemetry';
import { Emitter } from '../../../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { CreateWorkspace, ForgetWorkspace, GetWorkspace, ListWorkspaces, PickWorkspace, ReopenWorkspace, type WorkspaceEntry } from '../../../../platform/workspaces/common/workspaces';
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

  async open(id: string | null): Promise<WorkspaceInfo | null> {
    if (id !== null) return this.enter(id);
    const picked = await this.pick((picking) => picking.measure('workspace.dialog', () => this.channel.call(PickWorkspace, {})));
    return picked && this.enter(picked.id, picked);
  }
  async create(name: string): Promise<WorkspaceInfo | null> {
    // 만들고 나서 그만두면 빈 폴더가 남는다. 그래서 먼저 묻는다
    if (!(await this.mayLeave())) return null;
    const made = await this.pick((picking) => picking.measure('workspace.dialog', () => this.channel.call(CreateWorkspace, { name })));
    return made && this.enter(made.id, { ...made, asked: true });
  }
  async list(): Promise<WorkspaceEntry[]> {
    return (await this.channel.call(ListWorkspaces, {})).workspaces;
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

  private async mayLeave(): Promise<boolean> {
    if (!this.state.get().current) return true;
    const warnings = [...this.warnings].flatMap((warning) => warning() ?? []);
    return warnings.length === 0 || this.dialogs.confirm({ title: '다른 작업 폴더로 갈까요?', detail: warnings.join('\n'), confirm: '멈추고 가기' });
  }

  private async enter(id: string, { at, parent, asked = false }: { at?: number; parent?: Measurement; asked?: boolean } = {}): Promise<WorkspaceInfo | null> {
    const { flows } = this.telemetry;
    const before = this.state.get().current;
    // 같은 폴더를 다시 골랐으면 하던 일을 그대로 둔다
    if (before?.id === id) return before;
    if (!asked && !(await this.mayLeave())) return null;
    flows.begin(WORKSPACE_FLOW, 'workspace.open', { ...(at !== undefined && { at }), ...(parent && { parent }) });
    try {
      await flows.within(WORKSPACE_FLOW).measure('workspace.leave', () => this.leave());
      this.switching = true;
      const { workspace } = await flows.within(WORKSPACE_FLOW).measure('workspace.reopen', () => this.channel.call(ReopenWorkspace, { id })).catch((error: unknown) => {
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
registerSingleton(IWorkspaceService, WorkspaceService, [IWorkbenchChannel, IContextKeyService, ITelemetryService, IDialogService]);

registerAction(
  OpenWorkspace,
  { title: '작업 폴더 열기', icon: 'folder-open', keybinding: 'Ctrl+O', menus: [{ id: MenuId.AppFile, group: '1_open', order: 1 }, { id: MenuId.Workspace, group: '1_open', order: 1 }] },
  async (accessor, input) => ({ workspace: await accessor.get(IWorkspaceService).open(input?.id ?? null) }),
);
