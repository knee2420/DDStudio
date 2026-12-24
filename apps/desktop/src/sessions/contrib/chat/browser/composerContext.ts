import type { ContextItem } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { createId } from '../../../../base/common/ids';
import { ObservableValue } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { SummarizeSources } from '../../../../workbench/contrib/sources/common/sources';
import { IComposerContext, type NewContextItem } from '../common/chatService';

const sameTarget = (a: ContextItem['target'], b: ContextItem['target']) => a.uri === b.uri && a.sourceId === b.sourceId && JSON.stringify(a.anchor) === JSON.stringify(b.anchor);

class ComposerContext implements IComposerContext {
  readonly items = new ObservableValue<readonly ContextItem[]>([]);

  constructor(private readonly channel: IContractChannel) {}

  add({ kind, target, role = kind === 'folder' || kind === 'source' ? 'material' : 'edit', preview = target.label, use = role === 'material' ? 'first' : null, find = null }: NewContextItem): ContextItem {
    const known = this.items.get().find((item) => item.kind === kind && sameTarget(item.target, target));
    if (known) return known;
    const item: ContextItem = { id: createId('context'), kind, role, target, preview: preview.replaceAll(/\s+/g, ' ').trim().slice(0, 80), use, stats: null, find };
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
registerSingleton(IComposerContext, ComposerContext, [IWorkbenchChannel]);
