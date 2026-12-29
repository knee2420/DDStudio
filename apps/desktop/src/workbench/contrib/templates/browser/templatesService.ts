import type { Uri } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { ObservableValue } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { CreateFromTemplate, ITemplatesService, ListTemplates, type KitInfo } from '../common/templates';

/** 사는 곳의 오늘 */
export const today = (): string => new Date().toLocaleDateString('sv-SE');

class TemplatesService implements ITemplatesService {
  readonly kits = new ObservableValue<readonly KitInfo[] | null>(null);
  readonly folder = new ObservableValue<Uri>('');
  constructor(private readonly channel: IContractChannel) {
    channel.call(ListTemplates, {}).then(({ kits }) => this.kits.set(kits), onUnexpectedError);
  }
  setFolder(folder: Uri): void {
    this.folder.set(folder);
  }
  async create(templateId: string, values: Readonly<Record<string, string>>, folder: Uri): Promise<Uri[]> {
    return (await this.channel.call(CreateFromTemplate, { templateId, values: { ...values }, folder, today: today() })).uris;
  }
}
registerSingleton(ITemplatesService, TemplatesService, [IWorkbenchChannel]);
