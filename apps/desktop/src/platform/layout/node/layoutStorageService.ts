import { Sequencer } from '../../../base/common/async';
import { Disposable } from '../../../base/common/lifecycle';
import { hostContributions } from '../../instantiation/common/contributions';
import { IWindowChannel } from '../../ipc/common/channels';
import { IDatabase } from '../../storage/common/storage';
import { IWorkspaceHostService } from '../../workspaces/common/workspaces';
import { LoadLayout, SaveLayout, type LayoutKind } from '../common/layout';

type Layouts = Partial<Record<LayoutKind, Record<string, unknown>>>;

class LayoutStorage extends Disposable {
  private readonly sequence = new Sequencer();

  constructor(channel: IWindowChannel, private readonly database: IDatabase, workspaces: IWorkspaceHostService) {
    super();
    this.register(channel.handle(LoadLayout, async ({ kind }) => ({ content: (await this.read(workspaces.require().id))[kind] ?? null })));
    this.register(
      channel.handle(SaveLayout, ({ kind, content }) => {
        const { id } = workspaces.require();
        // 패널과 탭이 한꺼번에 저장되면 서로를 지울 수 있어 차례로 한다
        return this.sequence.run(id, async () => database.workspaces.saveLayout(id, JSON.stringify({ ...(await this.read(id)), [kind]: content })));
      }),
    );
  }

  private async read(workspaceId: string): Promise<Layouts> {
    const saved = await this.database.workspaces.get(workspaceId);
    try {
      return saved?.layoutJson ? (JSON.parse(saved.layoutJson) as Layouts) : {};
    } catch {
      return {};
    }
  }
}
hostContributions.register('layout', LayoutStorage, [IWindowChannel, IDatabase, IWorkspaceHostService]);
