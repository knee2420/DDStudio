import type { MarkId, MarkSetId, SourceId } from 'contracts';
import { Disposable } from '../../../../base/common/lifecycle';
import { combineObservables, ObservableValue, type IObservable } from '../../../../base/common/observable';
import type { DocumentSelection } from '../../../../editor/common/documentView';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ILayoutService } from '../../../browser/layout';
import type { SourceMark } from '../../../services/editor/browser/sourceViewModel';
import { ISourcesService, type SourceKey, type SourceState } from '../../sources/common/sources';
import { SaveMarks } from '../common/marks';

const VIEW = 'marks';

export interface ShownMarks {
  state: SourceState | null;
  /** 지금 보이는 벌 */
  setIds: readonly MarkSetId[];
  marks: readonly SourceMark[];
}
export const IMarksService = createServiceIdentifier<IMarksService>('marksService');
/** 어느 벌을 보는지, 무엇이 골라져 있는지. 마킹 자체는 자료 서비스가 가지고 있다 */
export interface IMarksService {
  shown(key: SourceKey): IObservable<ShownMarks>;
  readonly active: IObservable<MarkId | null>;
  setActive(markId: MarkId | null): void;
  switchSets(sourceId: SourceId, setIds: readonly MarkSetId[]): void;
  add(key: SourceKey, labelId: string, selection: DocumentSelection): Promise<void>;
  remove(key: SourceKey, markId: MarkId): Promise<void>;
}

class MarksService extends Disposable implements IMarksService {
  readonly active = new ObservableValue<MarkId | null>(null);
  private readonly chosen: ObservableValue<Readonly<Record<SourceId, readonly MarkSetId[]>>>;
  private readonly views = new Map<string, IObservable<ShownMarks>>();

  constructor(
    private readonly sources: ISourcesService,
    private readonly layout: ILayoutService,
    private readonly channel: IContractChannel,
  ) {
    super();
    const read = () => (layout.viewState(VIEW) ?? {}) as Readonly<Record<SourceId, readonly MarkSetId[]>>;
    this.chosen = new ObservableValue(read());
    this.register(layout.restored.onDidChange(() => this.chosen.set(read())));
  }

  shown(key: SourceKey): IObservable<ShownMarks> {
    const id = key.uri ?? `source:${key.sourceId}`;
    let view = this.views.get(id);
    if (!view) {
      const state = this.sources.stateOf(key);
      this.views.set(id, (view = combineObservables([state, this.chosen], (loaded, chosen) => this.show(loaded, chosen))));
    }
    return view;
  }
  private show(state: SourceState | null, chosen: Readonly<Record<SourceId, readonly MarkSetId[]>>): ShownMarks {
    if (!state?.source) return { state, setIds: [], marks: [] };
    const known = chosen[state.source.sourceId]?.filter((id) => state.sets.some((set) => set.markSetId === id));
    // 고른 적이 없으면 마지막 벌. 여러 벌을 겹쳐 칠하면 알아볼 수 없다
    const setIds = known ?? state.sets.slice(-1).map((set) => set.markSetId);
    const labels = new Map(state.sets.flatMap((set) => set.labels.map((label) => [`${set.markSetId}/${label.id}`, label] as const)));
    const marks = state.marks.flatMap((mark): SourceMark[] => {
      const label = labels.get(`${mark.markSetId}/${mark.labelId}`);
      if (!label || !setIds.includes(mark.markSetId) || mark.sourceId !== state.source!.sourceId || mark.state === 'lost') return [];
      return [{ id: mark.markId, anchor: mark.anchor, tone: mark.weight === 'unused' ? 'muted' : label.tone, shape: label.shape, label: [label.name, mark.reason, ...mark.fields.flatMap((field) => (field.value ? [`${field.name}: ${field.value}`] : [])), mark.state === 'changed' ? '원문이 바뀜' : ''].filter(Boolean).join(' · ') }];
    });
    return { state, setIds, marks };
  }

  setActive(markId: MarkId | null): void {
    this.active.set(markId);
  }
  switchSets(sourceId: SourceId, setIds: readonly MarkSetId[]): void {
    this.chosen.set({ ...this.chosen.get(), [sourceId]: setIds });
    this.layout.setViewState(VIEW, this.chosen.get());
  }
  async add(key: SourceKey, labelId: string, { text, anchor }: DocumentSelection): Promise<void> {
    const { marks: added } = await this.channel.call(SaveMarks, { target: { ...key, label: '' }, add: [{ labelId, anchor, quote: text }] });
    const [mark] = added;
    if (!mark) throw new AppError('io_error', '마킹을 남기지 못했습니다');
    // 방금 짚은 것이 보이게 내 벌을 켠다. 보던 벌은 그대로 둔다
    const now = this.shown(key).get().setIds;
    if (!now.includes(mark.markSetId)) this.switchSets(mark.sourceId, [...now, mark.markSetId]);
  }
  async remove(key: SourceKey, markId: MarkId): Promise<void> {
    await this.channel.call(SaveMarks, { target: { ...key, label: '' }, add: [], remove: [markId] });
    if (this.active.get() === markId) this.active.set(null);
  }
}
registerSingleton(IMarksService, MarksService, [ISourcesService, ILayoutService, IWorkbenchChannel]);
