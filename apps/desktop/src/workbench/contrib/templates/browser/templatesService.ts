import type { Uri } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import {
  CreateFromTemplate,
  DeleteCustomTemplate,
  ITemplatesService,
  ListTemplates,
  SaveCustomTemplate,
  TemplatesChanged,
  type AuthorDraft,
  type CustomTemplateInput,
  type KitInfo,
  type TemplateInfo,
  type TemplateTabMode,
} from '../common/templates';

/** 사는 곳의 오늘 */
export const today = (): string => new Date().toLocaleDateString('sv-SE');

class TemplatesService extends Disposable implements ITemplatesService {
  readonly kits = new ObservableValue<readonly KitInfo[] | null>(null);
  readonly folder = new ObservableValue<Uri>('');
  readonly selectedId = new ObservableValue<string | null>(null);
  readonly mode = new ObservableValue<TemplateTabMode>('hub');
  readonly recentIds = new ObservableValue<readonly string[]>([]);
  readonly authorDraft = new ObservableValue<AuthorDraft | null>(null);

  constructor(private readonly channel: IContractChannel) {
    super();
    channel.call(ListTemplates, {}).then(({ kits }) => this.kits.set(kits), onUnexpectedError);
    this.register(channel.on(TemplatesChanged, ({ kits }) => this.kits.set(kits)));
  }

  setFolder(folder: Uri): void {
    this.folder.set(folder);
  }
  select(templateId: string | null, nextMode?: TemplateTabMode): void {
    this.selectedId.set(templateId);
    if (nextMode) this.mode.set(nextMode);
  }
  setMode(mode: TemplateTabMode): void {
    this.mode.set(mode);
  }
  setAuthorDraft(draft: AuthorDraft | null): void {
    this.authorDraft.set(draft);
  }
  find(templateId: string): TemplateInfo | undefined {
    const kits = this.kits.get();
    if (!kits) return undefined;
    return kits.flatMap((kit) => kit.templates).find((t) => t.id === templateId);
  }
  async create(templateId: string, values: Readonly<Record<string, string>>, folder: Uri): Promise<Uri[]> {
    const { uris } = await this.channel.call(CreateFromTemplate, { templateId, values: { ...values }, folder, today: today() });
    const nextRecent = [templateId, ...this.recentIds.get().filter((id) => id !== templateId)].slice(0, 6);
    this.recentIds.set(nextRecent);
    return uris;
  }
  async saveCustom(input: CustomTemplateInput): Promise<string> {
    const { templateId, kits } = await this.channel.call(SaveCustomTemplate, input);
    this.kits.set(kits);
    this.selectedId.set(templateId);
    this.mode.set('use');
    this.authorDraft.set(null);
    return templateId;
  }
  async deleteCustom(templateId: string): Promise<void> {
    const { kits } = await this.channel.call(DeleteCustomTemplate, { templateId });
    this.kits.set(kits);
    if (this.selectedId.get() === templateId) {
      this.selectedId.set(null);
      this.mode.set('hub');
    }
  }
}
registerSingleton(ITemplatesService, TemplatesService, [IWorkbenchChannel]);
