import type { SourceId, Uri } from 'contracts';
import { combineObservables, ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { ISourceViewModels, type SourceMark, type SourceMarkLayer, type SourceViewInfo, type SourceViewModel } from './sourceViewModel';

const UNKNOWN = new ObservableValue<SourceViewInfo | null>(null);

class SourceViewModels implements ISourceViewModels {
  private info: ISourceViewModels['infoOf'] = () => UNKNOWN;
  private readonly bars: SourceMarkLayer['toolbar'][] = [];
  private readonly layers: SourceMarkLayer[] = [];
  private readonly models = new Map<string, SourceViewModel>();

  get toolbars(): readonly SourceMarkLayer['toolbar'][] {
    return [...this.bars, ...this.layers.map(({ toolbar }) => toolbar)];
  }
  addToolbar(toolbar: SourceMarkLayer['toolbar']): void {
    this.bars.push(toolbar);
  }
  setInfo(infoOf: ISourceViewModels['infoOf']): void {
    this.info = infoOf;
  }
  addLayer(layer: SourceMarkLayer): void {
    this.layers.push(layer);
    this.models.clear();
  }
  infoOf(sourceId: SourceId): IObservable<SourceViewInfo | null> {
    return this.info(sourceId);
  }
  modelOf(uri: Uri | null, sourceId: SourceId | null): SourceViewModel {
    const key = uri ?? `source:${sourceId}`;
    let model = this.models.get(key);
    if (!model) {
      const shown = this.layers.map((layer) => layer.marksOf(uri, sourceId));
      const marks = combineObservables(shown, (...lists) => (lists as (readonly SourceMark[])[]).flat());
      const active = combineObservables(this.layers.map((layer) => layer.active), (...ids) => (ids as (string | null)[]).findLast((id) => id !== null) ?? null);
      model = {
        marks: combineObservables([marks, active], (all, id) => ({ marks: all, active: id })),
        onMarkClick: (id) => this.layers[shown.findIndex((list) => list.get().some((mark) => mark.id === id))]?.onClick(id),
      };
      this.models.set(key, model);
    }
    return model;
  }
}
registerSingleton(ISourceViewModels, SourceViewModels, []);
