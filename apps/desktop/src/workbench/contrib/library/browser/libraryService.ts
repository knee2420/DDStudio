import type { DocumentSource, DocumentSourceId, Uri } from 'contracts';
import { createId } from '../../../../base/common/ids';
import { Disposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IFileService } from '../../../services/files/common/fileService';
import { WorkspaceRecords } from '../../../services/records/browser/workspaceRecords';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { createDocumentSource, ILibraryService, isSameSource, LibraryRecords, type NewDocumentSource } from '../common/library';

class LibraryService extends Disposable implements ILibraryService {
  private readonly records: WorkspaceRecords<typeof LibraryRecords.schema>;
  constructor(channel: IContractChannel, workspaces: IWorkspaceService, files: IFileService) {
    super();
    this.records = this.register(new WorkspaceRecords(channel, workspaces, LibraryRecords, (source) => source.documentSourceId));
    this.records.followFiles(files, ({ uri }) => uri, (source, uri) => ({ ...source, uri }));
  }
  get all(): IObservable<readonly DocumentSource[]> {
    return this.records.all;
  }
  async add(uri: Uri, given: NewDocumentSource): Promise<DocumentSource> {
    const source = createDocumentSource(uri, given, createId('libsrc'), Date.now());
    const same = this.all.get().find((each) => isSameSource(each, source));
    if (same) return same;
    await this.records.save(source);
    return source;
  }
  include(ids: readonly DocumentSourceId[], included: boolean): Promise<void> {
    return this.records.save(...this.all.get().filter((source) => ids.includes(source.documentSourceId) && source.included !== included).map((source) => ({ ...source, included, updatedAt: Date.now() })));
  }
  remove(id: DocumentSourceId): Promise<void> {
    return this.records.remove(id);
  }
  async copy(from: Uri, to: Uri): Promise<void> {
    const own = this.all.get().filter(({ uri }) => uri === from);
    const copies = own.map((source) => ({ ...source, uri: to })).filter((source) => !this.all.get().some((each) => isSameSource(each, source)));
    await this.records.save(...copies.map((source) => ({ ...source, documentSourceId: createId('libsrc') })));
  }
}
registerSingleton(ILibraryService, LibraryService, [IWorkbenchChannel, IWorkspaceService, IFileService]);
