import { isSameWork, mergeCitations, type InTextOptions } from 'citation-manager';
import type { Citation, CitationId, Uri } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { isMarkdown } from '../../../../editor/common/editorRegistry';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { IEditorService } from '../../../services/editor/common/editorService';
import { WorkspaceRecords } from '../../../services/records/browser/workspaceRecords';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { citationLink, readCitationLinks, restyle, writeReferences } from '../common/citationLinks';
import { CitationRecords, CitationsChanged, CitationStyleSetting, ICitationsService, SearchScholar } from '../common/citations';

class CitationsService extends Disposable implements ICitationsService {
  private readonly records: WorkspaceRecords<typeof CitationRecords.schema>;
  private readonly style: IObservable<string>;

  constructor(
    private readonly channel: IContractChannel,
    workspaces: IWorkspaceService,
    private readonly editors: IEditorService,
    private readonly texts: ITextFileService,
    settings: ISettingsService,
  ) {
    super();
    this.records = this.register(new WorkspaceRecords(channel, workspaces, CitationRecords, (citation) => citation.citationId));
    this.register(channel.on(CitationsChanged, ({ records }) => this.records.merge(records)));
    this.style = settings.observe(CitationStyleSetting);
    // 양식을 바꾸면 열어 둔 문서가 바로 바뀐다. 닫힌 문서는 다음에 인용을 고칠 때 맞춘다
    this.register(this.style.onDidChange(() => void this.restyleOpen().catch(onUnexpectedError)));
  }
  get all(): IObservable<readonly Citation[]> {
    return this.records.all;
  }
  find(citationId: CitationId): Citation | undefined {
    return this.records.find(citationId);
  }
  search(query: string, { openAccessOnly, signal }: { openAccessOnly: boolean; signal: AbortSignal }): ReturnType<ICitationsService['search']> {
    return this.channel.call(SearchScholar, { query, openAccessOnly }, { signal, timeoutMs: 40_000 });
  }

  async save(citation: Citation): Promise<Citation> {
    const same = this.all.get().find((each) => each.citationId === citation.citationId || isSameWork(each, citation));
    const kept = same ? mergeCitations(same, citation) : citation;
    await this.records.save(kept);
    return kept;
  }
  async update(citation: Citation): Promise<void> {
    await this.records.save({ ...citation, updatedAt: Date.now() });
    await this.restyleOpen();
  }
  remove(citationId: CitationId): Promise<void> {
    return this.records.remove(citationId);
  }

  linkOf(citation: Citation): string {
    return citationLink(citation, this.style.get());
  }
  async insert(citation: Citation, options: InTextOptions = {}): Promise<void> {
    const view = this.editors.activeView.get();
    const writing = view?.writing.get();
    if (!view || !writing) throw new AppError('invalid', '인용을 넣을 Markdown 문서를 열고 커서를 두세요');
    const kept = await this.save(citation);
    const before = writing.place()?.blockBefore ?? '';
    writing.insert(`${/(^|\s)$/.test(before) ? '' : ' '}${citationLink(kept, this.style.get(), options)}`);
    // 번호로 적는 양식과 참고문헌은 하나를 넣으면 다른 것도 달라진다
    await this.edit(view.uri, (text) => text);
  }
  change(uri: Uri, nth: number, options: InTextOptions | null): Promise<void> {
    return this.edit(uri, (text) => {
      const link = readCitationLinks(text)[nth];
      const citation = link && this.find(link.citationId);
      if (!link || (options && !citation)) throw new AppError('text_changed', '그사이 글이 바뀌어 인용을 찾지 못했습니다');
      const start = options === null && text[link.start - 1] === ' ' ? link.start - 1 : link.start;
      return text.slice(0, start) + (options ? citationLink(citation!, this.style.get(), options) : '') + text.slice(link.end);
    });
  }
  writeReferences(uri: Uri): Promise<void> {
    return this.edit(uri, (text) => {
      if (readCitationLinks(text).length === 0) throw new AppError('not_found', '본문에 인용이 없습니다', { hint: '먼저 「인용 찾기」로 인용을 넣으세요' });
      return writeReferences(text, this.byId(), this.style.get());
    });
  }

  private byId(): Map<CitationId, Citation> {
    return new Map(this.all.get().map((citation) => [citation.citationId, citation]));
  }
  private async edit(uri: Uri, change: (text: string) => string): Promise<void> {
    const reference = await this.texts.acquire(uri);
    try {
      const { model } = reference;
      const next = restyle(change(model.text), this.byId(), this.style.get());
      if (next !== model.text) model.setText(next, { origin: 'person' });
    } finally {
      reference.dispose();
    }
  }
  private async restyleOpen(): Promise<void> {
    const uris = new Set(this.editors.tabs.get().flatMap(({ uri }) => (uri !== null && isMarkdown(uri) ? [uri] : [])));
    for (const uri of uris) await this.edit(uri, (text) => text);
  }
}
registerSingleton(ICitationsService, CitationsService, [IWorkbenchChannel, IWorkspaceService, IEditorService, ITextFileService, ISettingsService]);
