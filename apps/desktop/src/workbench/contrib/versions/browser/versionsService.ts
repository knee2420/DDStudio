import type { TaskId, Uri } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { CommitVersion, CompareVersions, GetVersionStatus, IVersionsService, ListVersions, RestoreVersion, VersionsChanged, type ChangeStatus, type VersionedFile, type VersionInfo } from '../common/versions';

const NONE: ChangeStatus = { changes: [], baseline: null, ready: false };

class VersionsService extends Disposable implements IVersionsService {
  readonly versions = new ObservableValue<readonly VersionInfo[]>([]);
  readonly status = new ObservableValue<ChangeStatus>(NONE);

  constructor(
    private readonly channel: IContractChannel,
    private readonly texts: ITextFileService,
    workspaces: IWorkspaceService,
  ) {
    super();
    const refresh = () => void this.refresh().catch(onUnexpectedError);
    this.register(
      channel.on(VersionsChanged, ({ status, list }) => {
        this.status.set(status);
        if (list) refresh();
      }),
    );
    this.register(workspaces.onDidOpen(refresh));
    if (workspaces.state.get().current) refresh();
  }

  private async refresh(): Promise<void> {
    const [{ versions }, status] = await Promise.all([this.channel.call(ListVersions, {}), this.channel.call(GetVersionStatus, {})]);
    this.versions.set(versions);
    this.status.set(status);
  }

  async commit(label?: string, { author = 'person', taskId = null }: { author?: 'person' | 'agent'; taskId?: TaskId | null } = {}): Promise<VersionInfo | null> {
    await this.saveAll();
    const { version, created } = await this.channel.call(CommitVersion, { label: label?.trim() || null, author, taskId });
    return created ? version : null;
  }
  async history(uri: Uri): Promise<readonly VersionInfo[]> {
    return (await this.channel.call(ListVersions, { uri })).versions;
  }
  async compare(from: string, to: string | null, uri: Uri | null): Promise<{ before: VersionedFile[]; after: VersionedFile[] }> {
    if (to === null) await this.saveAll();
    return this.channel.call(CompareVersions, { from, to, uri });
  }
  async restore(id: string, uris: readonly Uri[] | null): Promise<{ safety: VersionInfo; changed: Uri[] }> {
    await this.saveAll();
    return this.channel.call(RestoreVersion, { id, uris: uris && [...uris] });
  }

  private async saveAll(): Promise<void> {
    if (!(await this.texts.saveAll())) throw new AppError('conflict', '저장하지 못한 문서가 있습니다. 먼저 풀어 주세요');
  }
}
registerSingleton(IVersionsService, VersionsService, [IWorkbenchChannel, ITextFileService, IWorkspaceService]);
