import type { ContextItem, OpenPage, Uri } from 'contracts';
import { z } from 'zod';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { isInside, movedPath } from '../../../../base/common/path';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { IFileService } from '../../../../workbench/services/files/common/fileService';
import { getContextSources, IContextSourcesService, type ContextSource } from '../../../browser/contextSources';
import { combineContributions, relinkPages, type ContextValues, type SentContext } from '../common/contextSources';

const VIEW_STATE = 'contextSources';
const KEEP_CONVERSATIONS = 100;
const Values = z.record(z.string(), z.unknown());
const Saved = z.object({ last: Values.nullable().default(null), conversations: z.record(z.string(), Values).default({}) });
type Saved = z.infer<typeof Saved>;
/** 웹은 전에 대화 화면이 들고 있었다 */
const Before = z.object({ web: z.string() });

class ContextSourcesService extends Disposable implements IContextSourcesService {
  readonly values = new ObservableValue<ContextValues>({});
  private conversationId: string | null = null;

  constructor(
    private readonly layout: ILayoutService,
    files: IFileService,
    private readonly services: IInstantiationService,
  ) {
    super();
    this.register(layout.restored.onDidChange((restored) => restored && this.refresh()));
    this.register(files.onDidMove(({ from, to }) => this.followFiles((uri) => movedPath(uri, from, to))));
    this.register(files.onDidTrash((uris) => this.followFiles((uri) => (uris.some((gone) => isInside(uri, gone)) ? null : uri))));
  }

  open(conversationId: string | null): void {
    this.conversationId = conversationId;
    this.refresh();
  }
  valueOf<T>(source: ContextSource<T>): T {
    return this.read(source, this.values.get());
  }
  isInitial(source: ContextSource): boolean {
    return JSON.stringify(this.valueOf(source)) === JSON.stringify(source.initial);
  }
  set<T>(source: ContextSource<T>, value: T): void {
    const values = { ...this.values.get(), [source.id]: value };
    this.save({ ...this.keep(values), last: values });
  }
  pin(item: ContextItem): boolean {
    const source = getContextSources().find((each) => each.pin);
    if (!source) return false;
    this.set(source, source.pin!(this.valueOf(source), item));
    return true;
  }
  take(): SentContext {
    const values = this.values.get();
    if (this.conversationId !== null && !this.saved().conversations[this.conversationId]) this.save(this.keep(values));
    return this.peek();
  }
  peek(): SentContext {
    const sources = getContextSources();
    return combineContributions(
      sources.map((source) => source.resolve(this.services, this.valueOf(source))),
      sources.filter((source) => !this.isInitial(source)).map((source) => source.summarize(this.services, this.valueOf(source))),
    );
  }

  relinkPages(pages: readonly OpenPage[]): { pages: OpenPage[]; closed: OpenPage[] } {
    return relinkPages(pages, getContextSources().flatMap((source) => source.openPages?.(this.services) ?? []));
  }

  private read<T>(source: ContextSource<T>, values: ContextValues): T {
    // 읽지 못하는 옛 값이면 그 출처만 처음 값으로
    const found = source.schema.safeParse(values[source.id]);
    return found.success ? found.data : source.initial;
  }
  private saved(): Saved {
    return Saved.safeParse(this.layout.viewState(VIEW_STATE)).data ?? Saved.parse({});
  }
  /** 이 대화의 값을 가장 최근 것으로 둔다. 오래된 대화의 값은 버린다 */
  private keep(values: ContextValues): Saved {
    const saved = this.saved();
    if (this.conversationId === null) return saved;
    const others = Object.entries(saved.conversations).filter(([id]) => id !== this.conversationId);
    return { ...saved, conversations: Object.fromEntries([...others, [this.conversationId, { ...values }] as const].slice(-KEEP_CONVERSATIONS)) };
  }
  private save(saved: Saved): void {
    this.layout.setViewState(VIEW_STATE, saved);
    this.refresh();
  }
  private refresh(): void {
    const { last, conversations } = this.saved();
    const own = this.conversationId === null ? undefined : conversations[this.conversationId];
    this.values.set(own ?? last ?? Before.safeParse(this.layout.viewState('chat')).data ?? {});
  }
  private followFiles(moved: (uri: Uri) => Uri | null): void {
    const followers = getContextSources().filter((source) => source.followFiles);
    const follow = (values: ContextValues): Record<string, unknown> => ({ ...values, ...Object.fromEntries(followers.filter(({ id }) => id in values).map((source) => [source.id, source.followFiles!(this.read(source, values), moved)])) });
    const { last, conversations } = this.saved();
    this.save({ last: last && follow(last), conversations: Object.fromEntries(Object.entries(conversations).map(([id, values]) => [id, follow(values)])) });
  }
}
registerSingleton(IContextSourcesService, ContextSourcesService, [ILayoutService, IFileService, IInstantiationService]);
