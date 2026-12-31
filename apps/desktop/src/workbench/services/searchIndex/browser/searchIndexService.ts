import type { Uri } from 'contracts';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import type { FileMove } from '../../files/common/fileService';
import {
  FixLinks, GetAllLinks, GetBrokenLinks, GetDocumentLinks, GetIndexStatus, GetTags, IndexStatusChanged, ISearchIndexService, LinksChanged, PlanLinkFixes, QueryFiles, RebuildIndex, SearchFiles,
  type BrokenLinks, type DocumentLinks, type FoundText, type IndexStatus, type LinkFix,
} from '../common/searchIndex';

class SearchIndexService extends Disposable implements ISearchIndexService {
  readonly status = new ObservableValue<IndexStatus>({ phase: 'indexing', done: 0, total: 0 });
  private readonly linksChanged = this.register(new Emitter<void>());
  readonly onDidChangeLinks = this.linksChanged.event;

  constructor(private readonly channel: IContractChannel) {
    super();
    let told = false;
    this.register(channel.on(IndexStatusChanged, ({ status }) => {
      told = true;
      this.status.set(status);
    }));
    this.register(channel.on(LinksChanged, () => this.linksChanged.fire()));
    // 이 화면이 늦게 떠서 지나간 알림이 있을 수 있다
    channel.call(GetIndexStatus, {}).then(({ status }) => void (told || this.status.set(status)), onUnexpectedError);
  }

  search(query: { text: string; matchCase: boolean }, signal?: AbortSignal): Promise<FoundText> {
    return this.channel.call(SearchFiles, query, { signal });
  }
  query(query: { text: string; matchCase: boolean }, signal?: AbortSignal): Promise<FoundText> {
    return this.channel.call(QueryFiles, query, { signal });
  }
  async tags() {
    return (await this.channel.call(GetTags, {})).tags;
  }
  async linksOf(uri: Uri): Promise<DocumentLinks> {
    return (await this.channel.call(GetDocumentLinks, { uri })).links;
  }
  async allLinks() {
    return (await this.channel.call(GetAllLinks, {})).links;
  }
  async brokenLinks(): Promise<BrokenLinks> {
    return (await this.channel.call(GetBrokenLinks, {})).broken;
  }
  async rebuild(): Promise<void> {
    await this.channel.call(RebuildIndex, {});
  }
  async planFixes(moves: readonly FileMove[], saved: readonly Uri[]): Promise<LinkFix[]> {
    // 큰 폴더를 처음 색인하는 중이면 끝날 때까지 기다린다
    return (await this.channel.call(PlanLinkFixes, { moves: [...moves], saved: [...saved] })).fixes;
  }
  fix(moves: readonly FileMove[], fixes: readonly LinkFix[]) {
    return this.channel.call(FixLinks, { moves: [...moves], fixes: [...fixes] });
  }
}
registerSingleton(ISearchIndexService, SearchIndexService, [IWorkbenchChannel]);
