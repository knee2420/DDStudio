import type { Uri } from 'contracts';
import { sameEntries } from '../../../../base/common/collections';
import { toDisposable, type IDisposable } from '../../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { IDecorationsService, mergeDecoration, type FileDecoration, type FileDecorations } from '../common/decorations';

class DecorationsService implements IDecorationsService {
  readonly decorations = new ObservableValue<FileDecorations>(new Map());
  private readonly providers = new Set<{ provider: IObservable<FileDecorations>; order: number }>();

  constructor(private readonly telemetry?: ITelemetryService) {}

  addProvider(provider: IObservable<FileDecorations>, order: number): IDisposable {
    const entry = { provider, order };
    this.providers.add(entry);
    const subscription = provider.onDidChange(() => this.refresh());
    this.refresh();
    return toDisposable(() => {
      subscription.dispose();
      this.providers.delete(entry);
      this.refresh();
    });
  }

  private refresh(): void {
    const startedAt = this.telemetry?.enabled ? performance.now() : 0;
    const merged = new Map<Uri, FileDecoration>();
    for (const { provider } of [...this.providers].sort((a, b) => a.order - b.order)) {
      for (const [uri, own] of provider.get()) {
        const below = merged.get(uri);
        merged.set(uri, below ? mergeDecoration(below, own) : own);
      }
    }
    // 저장할 때마다 같은 표시가 다시 온다. 달라졌을 때만 알려야 목록을 다시 그리지 않는다
    if (!sameEntries(merged, this.decorations.get())) this.decorations.set(merged);
    if (this.telemetry?.enabled) {
      this.telemetry.observe('render.decorations_ms', performance.now() - startedAt, { about: { entries: merged.size, providers: this.providers.size } });
    }
  }
}
registerSingleton(IDecorationsService, DecorationsService, [ITelemetryService]);
