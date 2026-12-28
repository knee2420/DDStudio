import type { WorkspaceInfo } from 'contracts';
import type { Measurement } from 'telemetry';
import { Emitter } from '../../../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { registerAction, MenuId } from '../../../../platform/actions/common/actions';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { GetWorkspace, PickWorkspace, ReopenWorkspace } from '../../../../platform/workspaces/common/workspaces';
import { APP_FLOW, ITelemetryService, WORKSPACE_FLOW } from '../../../../platform/telemetry/common/telemetry';
import { WorkspaceOpenKey } from '../../../common/contextkeys';
import { IWorkspaceService, OpenWorkspace, type WorkspaceState } from '../common/workspace';

class WorkspaceService extends Disposable implements IWorkspaceService {
  readonly state = new ObservableValue<WorkspaceState>({ ready: false, current: null, recent: [] });
  private readonly opened = this.register(new Emitter<WorkspaceInfo>());
  readonly onDidOpen = this.opened.event;
  private readonly participants = new Set<() => Promise<void>>();
  switching = false;

  constructor(
    private readonly channel: IContractChannel,
    private readonly contextKeys: IContextKeyService,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
  }

  onWillLeave(participant: () => Promise<void>): IDisposable {
    this.participants.add(participant);
    return toDisposable(() => this.participants.delete(participant));
  }

  async restore(): Promise<void> {
    const { workspace } = await this.refresh(APP_FLOW);
    if (workspace) this.opened.fire(workspace);
    // 폴더를 고르는 화면이 끝이다. 열린 폴더가 있으면 파일 목록이 보일 때 끝난다
    else this.telemetry.flows.finish(APP_FLOW);
  }

  async open(id: string | null): Promise<WorkspaceInfo | null> {
    const { flows } = this.telemetry;
    // 사람이 고르는 시간은 여는 시간에 넣지 않는다. 고른 뒤부터 잰다
    const picking = id === null ? this.telemetry.start('workspace.pick') : undefined;
    if (!picking) flows.begin(WORKSPACE_FLOW, 'workspace.open');
    try {
      await (picking ?? flows.within(WORKSPACE_FLOW)).measure('workspace.leave', () => this.leave());
      const before = this.state.get().current;
      this.switching = true;
      const workspace = picking ? await this.pick(picking) : (await flows.within(WORKSPACE_FLOW).measure('workspace.reopen', () => this.channel.call(ReopenWorkspace, { id: id! }))).workspace;
      await this.refresh(WORKSPACE_FLOW);
      if (workspace && workspace.id !== before?.id) this.opened.fire(workspace);
      // 같은 폴더를 다시 골랐으면 새로 보일 것이 없다
      else flows.cancel(WORKSPACE_FLOW);
      return workspace;
    } catch (error) {
      picking?.fail(error);
      flows.fail(WORKSPACE_FLOW, error);
      throw error;
    } finally {
      this.switching = false;
    }
  }

  private async leave(): Promise<void> {
    for (const participant of this.participants) await participant();
  }

  private async pick(picking: Measurement): Promise<WorkspaceInfo | null> {
    const { workspace, pickedAt } = await picking.measure('workspace.dialog', () => this.channel.call(PickWorkspace, {}));
    if (workspace) this.telemetry.flows.begin(WORKSPACE_FLOW, 'workspace.open', { at: pickedAt, parent: picking });
    picking.end();
    return workspace;
  }

  private async refresh(flow: string) {
    const found = await this.telemetry.flows.within(flow).measure('workspace.refresh', () => this.channel.call(GetWorkspace, {}));
    this.contextKeys.set(WorkspaceOpenKey, found.workspace !== null);
    this.state.set({ ready: true, current: found.workspace, recent: found.recent });
    return found;
  }
}
registerSingleton(IWorkspaceService, WorkspaceService, [IWorkbenchChannel, IContextKeyService, ITelemetryService]);

registerAction(
  OpenWorkspace,
  { title: '작업 폴더 열기', icon: 'folder-open', keybinding: 'Ctrl+O', menus: [{ id: MenuId.AppFile, group: '1_open', order: 1 }] },
  async (accessor, input) => ({ workspace: await accessor.get(IWorkspaceService).open(input?.id ?? null) }),
);
