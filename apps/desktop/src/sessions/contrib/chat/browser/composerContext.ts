import type { ContextItem } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import type { IDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { SummarizeSources } from '../../../../workbench/contrib/sources/common/sources';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { createContextItem, isSameTarget, type NewContextItem } from '../../../services/contextSources/common/contextSources';
import { IComposerContext } from '../common/chatService';
import { contextOfPick } from './contextItems';

class ComposerContext implements IComposerContext {
  readonly items = new ObservableValue<readonly ContextItem[]>([]);

  readonly picked = new ObservableValue<readonly ContextItem[]>([]);
  private following: IDisposable | null = null;

  constructor(
    private readonly channel: IContractChannel,
    private readonly editors: IEditorService,
  ) {
    editors.activeView.onDidChange(() => this.follow());
    this.follow();
  }

  /** 보고 있는 문서에서 고른 것을 따라간다 */
  private follow(): void {
    this.following?.dispose();
    const picks = this.editors.activeView.get()?.picks;
    const read = () => {
      const added = contextOfPick(this.editors.active.get(), picks?.current.get() ?? null).map(createContextItem);
      if (added.length > 0 || this.picked.get().length > 0) this.picked.set(added.filter((item) => !this.items.get().some((own) => isSameTarget(own.target, item.target))));
    };
    this.following = picks?.current.onDidChange(read) ?? null;
    read();
  }
  keepPicked(change?: { id: string; role: ContextItem['role'] }): void {
    for (const item of this.takePicked()) {
      const kept = this.add(item);
      if (item.id === change?.id) this.update(kept.id, { role: change.role });
    }
  }
  dropPicked(): void {
    this.editors.activeView.get()?.picks?.clear();
    this.picked.set([]);
  }
  takePicked(): ContextItem[] {
    this.editors.activeView.get()?.picks?.settle();
    const picked = [...this.picked.get()];
    if (picked.length > 0) this.dropPicked();
    return picked;
  }


  add(added: NewContextItem): ContextItem {
    const { kind, target } = added;
    const known = this.items.get().find((item) => item.kind === kind && isSameTarget(item.target, target));
    if (known) return known;
    const item = createContextItem(added);
    this.items.update((items) => [...items, item]);
    if (kind === 'folder') void this.count(item).catch(onUnexpectedError);
    return item;
  }
  /** 폴더면 자료가 얼마나 되는지 조각에 보인다. 보내기를 막지는 않는다 */
  private async count({ id, target }: ContextItem): Promise<void> {
    const { stats } = await this.channel.call(SummarizeSources, { targets: [target] });
    this.items.update((items) => items.map((item) => (item.id === id ? { ...item, stats } : item)));
  }
  update(id: string, change: Partial<Pick<ContextItem, 'role' | 'use'>>): void {
    this.items.update((items) =>
      items.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...change };
        return { ...next, use: next.role === 'material' ? (next.use ?? 'first') : null };
      }),
    );
  }
  remove(id: string): void {
    this.items.update((items) => items.filter((item) => item.id !== id));
  }
  take(): ContextItem[] {
    const items = [...this.items.get()];
    if (items.length > 0) this.items.set([]);
    return items;
  }
}
registerSingleton(IComposerContext, ComposerContext, [IWorkbenchChannel, IEditorService]);
