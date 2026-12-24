import type { WorkspaceInfo } from 'contracts';
import { Emitter } from '../../../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { registerAction, MenuId } from '../../../../platform/actions/common/actions';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { GetWorkspace, PickWorkspace, ReopenWorkspace } from '../../../../platform/workspaces/common/workspaces';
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
  ) {
    super();
  }

  onWillLeave(participant: () => Promise<void>): IDisposable {
    this.participants.add(participant);
    return toDisposable(() => this.participants.delete(participant));
  }

  async restore(): Promise<void> {
    const { workspace } = await this.refresh();
    if (workspace) this.opened.fire(workspace);
  }

  async open(id: string | null): Promise<WorkspaceInfo | null> {
    for (const participant of this.participants) await participant();
    const before = this.state.get().current;
    this.switching = true;
    try {
      const { workspace } = id === null ? await this.channel.call(PickWorkspace, {}) : await this.channel.call(ReopenWorkspace, { id });
      await this.refresh();
      if (workspace && workspace.id !== before?.id) this.opened.fire(workspace);
      return workspace;
    } finally {
      this.switching = false;
    }
  }

  private async refresh() {
    const found = await this.channel.call(GetWorkspace, {});
    this.contextKeys.set(WorkspaceOpenKey, found.workspace !== null);
    this.state.set({ ready: true, current: found.workspace, recent: found.recent });
    return found;
  }
}
registerSingleton(IWorkspaceService, WorkspaceService, [IWorkbenchChannel, IContextKeyService]);

registerAction(
  OpenWorkspace,
  { title: '작업 폴더 열기', icon: 'folder-open', keybinding: 'Ctrl+O', menus: [{ id: MenuId.AppFile, group: '1_open', order: 1 }] },
  async (accessor, input) => ({ workspace: await accessor.get(IWorkspaceService).open(input?.id ?? null) }),
);
