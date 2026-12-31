import type { ErrorShape } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { ApprovePendingFile, IPendingFilesService, ListPendingFiles, PendingFilesChanged, RejectPendingFile, type PendingFileItem } from '../common/pendingFiles';

class PendingFilesService extends Disposable implements IPendingFilesService {
  readonly items = new ObservableValue<readonly PendingFileItem[]>([]);

  constructor(
    private readonly channel: IContractChannel,
    workspaces: IWorkspaceService,
    private readonly notifications: INotificationService,
  ) {
    super();
    this.register(channel.on(PendingFilesChanged, ({ items }) => this.items.set(items)));
    this.register(
      workspaces.onDidOpen(() => {
        this.items.set([]);
        void this.load().catch(onUnexpectedError);
      }),
    );
    if (workspaces.state.get().current) void this.load().catch(onUnexpectedError);
  }

  private async load(): Promise<void> {
    const { items } = await this.channel.call(ListPendingFiles, {});
    this.items.set(items);
  }

  approve(id: string | null): Promise<void> {
    return this.decide(() => this.channel.call(ApprovePendingFile, { id }), '승인하지 못한 것이 있습니다');
  }
  reject(id: string | null): Promise<void> {
    return this.decide(() => this.channel.call(RejectPendingFile, { id }), '거절하지 못한 것이 있습니다');
  }
  private async decide(ask: () => Promise<{ failed: ErrorShape[] }>, title: string): Promise<void> {
    try {
      const { failed } = await ask();
      for (const error of failed) this.notifications.error(error, title);
    } catch (error) {
      this.notifications.error(error, title);
    }
  }
}

registerSingleton(IPendingFilesService, PendingFilesService, [IWorkbenchChannel, IWorkspaceService, INotificationService]);

class PendingFilesClient {
  constructor(..._services: unknown[]) {}
}
windowContributions.register('pendingFiles', PendingFilesClient, [IPendingFilesService]);
